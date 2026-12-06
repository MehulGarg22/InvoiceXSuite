import base64
import hashlib
import json
from datetime import datetime, timezone
from threading import RLock
from urllib.parse import quote

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

MAX_ITEM = 320 * 1024
URL_TTL = 180
MAX_TRANSACTION_BYTES = 4 * 1024 * 1024 - 128 * 1024
MAX_TRANSACTION_ITEMS = 100


def validate_transaction(records, checks):
    keys = [key for key, *_ in (*records, *checks)]
    if len(keys) > MAX_TRANSACTION_ITEMS or len(set(keys)) != len(keys):
        raise TooLarge("A transaction requires at most 100 distinct record keys.")
    size = sum(len(packed(data).encode()) for _, data, _ in records)
    if size > MAX_TRANSACTION_BYTES:
        raise TooLarge("Records exceed the atomic transaction size limit.")


class Conflict(Exception):
    pass


class TooLarge(ValueError):
    pass


class MissingFile(ValueError):
    pass


def now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def packed(data):
    value = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    if len(value.encode()) > MAX_ITEM:
        raise TooLarge("Record exceeds the 320 KiB storage limit. Shorten descriptions or split content.")
    return value


def key_for(owner, key):
    return {"PK": {"S": f"USER#{owner}"}, "SK": {"S": key}}


class Dynamo:
    def __init__(self, table):
        self.table = table
        self.client = boto3.client("dynamodb", region_name="us-east-1")

    def get(self, owner, key):
        item = self.client.get_item(TableName=self.table, Key=key_for(owner, key), ConsistentRead=True).get("Item")
        return json.loads(item["data"]["S"]) if item else None

    def page(self, owner, prefix, after=None, size=25):
        params = {
            "TableName": self.table, "ConsistentRead": True,
            "KeyConditionExpression": "PK = :owner AND begins_with(SK, :prefix)",
            "ExpressionAttributeValues": {":owner": {"S": f"USER#{owner}"}, ":prefix": {"S": prefix}},
            "Limit": size,
        }
        if after:
            params["ExclusiveStartKey"] = key_for(owner, after)
        result = self.client.query(**params)
        cursor = result.get("LastEvaluatedKey", {}).get("SK", {}).get("S")
        return [json.loads(item["data"]["S"]) for item in result["Items"]], cursor

    def put(self, owner, key, data, *, create=False, version=None, prior=None):
        value = packed(data)
        params = {"Item": {**key_for(owner, key), "data": {"S": value}}}
        if "version" in data:
            params["Item"]["version"] = {"N": str(data["version"])}
        if create:
            params["ConditionExpression"] = "attribute_not_exists(SK)"
        elif version is not None:
            params["ConditionExpression"] = "#version = :version"
            params["ExpressionAttributeNames"] = {"#version": "version"}
            params["ExpressionAttributeValues"] = {":version": {"N": str(version)}}
        elif prior is not None:
            params["ConditionExpression"] = "#data = :prior"
            params["ExpressionAttributeNames"] = {"#data": "data"}
            params["ExpressionAttributeValues"] = {":prior": {"S": packed(prior)}}
        try:
            self.client.put_item(TableName=self.table, **params)
        except self.client.exceptions.ConditionalCheckFailedException as error:
            raise Conflict("The record changed. Reload and review the current version.") from error
        return data

    def delete(self, owner, key, prior):
        try:
            self.client.delete_item(
                TableName=self.table, Key=key_for(owner, key), ConditionExpression="#data = :prior",
                ExpressionAttributeNames={"#data": "data"}, ExpressionAttributeValues={":prior": {"S": packed(prior)}},
            )
        except self.client.exceptions.ConditionalCheckFailedException as error:
            raise Conflict("The record changed. Reload before deleting it.") from error

    def restore(self, owner, records, *, checks=()):
        records, checks = tuple(records), tuple(checks)
        validate_transaction(records, checks)
        items = []
        for key, data, prior in records:
            item = {**key_for(owner, key), "data": {"S": packed(data)}}
            if "version" in data:
                item["version"] = {"N": str(data["version"])}
            put = {"TableName": self.table, "Item": item}
            if prior is None:
                put["ConditionExpression"] = "attribute_not_exists(SK)"
            else:
                put.update(ConditionExpression="#data = :prior", ExpressionAttributeNames={"#data": "data"},
                           ExpressionAttributeValues={":prior": {"S": packed(prior)}})
            items.append({"Put": put})
        for key, prior in checks:
            items.append({"ConditionCheck": {
                "TableName": self.table, "Key": key_for(owner, key),
                "ConditionExpression": "#data = :prior", "ExpressionAttributeNames": {"#data": "data"},
                "ExpressionAttributeValues": {":prior": {"S": packed(prior)}},
            }})
        if items:
            try:
                self.client.transact_write_items(TransactItems=items)
            except self.client.exceptions.TransactionCanceledException as error:
                raise Conflict("Data changed during restore. Review the current records and retry.") from error


class Memory:
    """In-memory test double used by the loopback development server and tests."""

    def __init__(self):
        self.data = {}
        self.lock = RLock()

    def get(self, owner, key):
        with self.lock:
            value = self.data.get((owner, key))
            return json.loads(value) if value is not None else None

    def page(self, owner, prefix, after=None, size=25):
        with self.lock:
            keys = sorted(key for user, key in self.data if user == owner and key.startswith(prefix) and (not after or key > after))
            return [self.get(owner, key) for key in keys[:size]], keys[size - 1] if len(keys) > size else None

    def put(self, owner, key, data, *, create=False, version=None, prior=None):
        with self.lock:
            current = self.get(owner, key)
            if (create and current is not None) or (version is not None and (current or {}).get("version") != version) or (prior is not None and prior != current):
                raise Conflict("The record changed. Reload and review the current version.")
            self.data[owner, key] = packed(data)
            return data

    def delete(self, owner, key, prior):
        with self.lock:
            if self.get(owner, key) != prior:
                raise Conflict("The record changed. Reload before deleting it.")
            self.data.pop((owner, key), None)

    def restore(self, owner, records, *, checks=()):
        records, checks = tuple(records), tuple(checks)
        validate_transaction(records, checks)
        with self.lock:
            if any(self.get(owner, key) != prior for key, prior in checks):
                raise Conflict("Data changed during the transaction. Review and retry.")
            updated = {}
            for key, data, prior in records:
                if self.get(owner, key) != prior:
                    raise Conflict("Data changed during restore. Review the current records and retry.")
                updated[owner, key] = packed(data)
            self.data.update(updated)


def iterate(repo, owner, prefix):
    cursor = None
    while True:
        records, cursor = repo.page(owner, prefix, cursor, 100)
        yield from records
        if not cursor:
            return


def checksum64(hex_value):
    return base64.b64encode(bytes.fromhex(hex_value)).decode()


def verify_magic(mime, prefix):
    signatures = {
        "application/pdf": b"%PDF-", "image/png": b"\x89PNG\r\n\x1a\n", "image/jpeg": b"\xff\xd8\xff",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": b"PK\x03\x04",
    }
    if mime == "text/plain":
        if b"\x00" in prefix:
            raise MissingFile("The uploaded file is not plain text.")
        return
    if mime not in signatures or not prefix.startswith(signatures[mime]):
        raise MissingFile("The uploaded file does not match its declared format.")


class S3Files:
    def __init__(self, bucket):
        self.bucket = bucket
        self.client = boto3.client(
            "s3", region_name="us-east-1",
            config=Config(signature_version="s3v4", s3={
                "us_east_1_regional_endpoint": "regional",
                "addressing_style": "virtual",
            }),
        )

    def upload(self, key, record):
        headers = {"Content-Type": record["mime"], "If-None-Match": "*", "x-amz-checksum-sha256": checksum64(record["checksum"])}
        url = self.client.generate_presigned_url("put_object", Params={
            "Bucket": self.bucket, "Key": key, "ContentType": record["mime"], "ContentLength": record["size"],
            "ChecksumSHA256": headers["x-amz-checksum-sha256"], "IfNoneMatch": "*",
        }, ExpiresIn=URL_TTL)
        return {"url": url, "headers": headers}

    def write(self, key, data, record):
        if len(data) != record["size"] or hashlib.sha256(data).hexdigest() != record["checksum"]:
            raise MissingFile("Upload size or checksum does not match.")
        verify_magic(record["mime"], data[:16])
        try:
            self.client.put_object(
                Bucket=self.bucket, Key=key, Body=data, ContentType=record["mime"], ContentLength=record["size"],
                ChecksumSHA256=checksum64(record["checksum"]), IfNoneMatch="*",
            )
        except ClientError as error:
            if error.response["Error"]["Code"] in {"409", "412", "ConditionalRequestConflict", "PreconditionFailed"}:
                raise Conflict("File already uploaded or changed during upload.") from error
            raise

    def verify(self, key, record):
        try:
            item = self.client.head_object(Bucket=self.bucket, Key=key, ChecksumMode="ENABLED")
        except ClientError as error:
            if error.response["Error"]["Code"] in {"404", "403", "NoSuchKey"}:
                raise MissingFile("Upload is missing or has expired. Retry the upload.") from error
            raise
        if (item["ContentLength"], item["ContentType"], item.get("ChecksumSHA256")) != (record["size"], record["mime"], checksum64(record["checksum"])):
            raise MissingFile("Upload size, media type, or checksum does not match.")
        stream = self.client.get_object(Bucket=self.bucket, Key=key, Range="bytes=0-15")["Body"]
        with stream:
            verify_magic(record["mime"], stream.read(16))

    def download(self, key, record, filename=None):
        params = {"Bucket": self.bucket, "Key": key, "ResponseContentType": record["mime"]}
        if filename:
            params["ResponseContentDisposition"] = "attachment; filename*=UTF-8''" + quote(filename, safe="")
        return self.client.generate_presigned_url("get_object", Params=params, ExpiresIn=URL_TTL)

    def delete(self, key):
        self.client.delete_object(Bucket=self.bucket, Key=key)


class MemoryFiles:
    def __init__(self):
        self.objects = {}
        self.lock = RLock()

    def upload(self, key, record):
        return {"url": "/api/development/files/" + key, "headers": {
            "Content-Type": record["mime"], "If-None-Match": "*",
            "x-amz-checksum-sha256": checksum64(record["checksum"]),
        }}

    def write(self, key, data, record):
        if len(data) != record["size"] or hashlib.sha256(data).hexdigest() != record["checksum"]:
            raise MissingFile("Upload size or checksum does not match.")
        verify_magic(record["mime"], data[:16])
        with self.lock:
            if key in self.objects:
                raise Conflict("File already uploaded.")
            self.objects[key] = data

    def verify(self, key, record):
        with self.lock:
            data = self.objects.get(key)
        if data is None or len(data) != record["size"] or hashlib.sha256(data).hexdigest() != record["checksum"]:
            raise MissingFile("Upload is missing or does not match.")

    def download(self, key, record, filename=None):
        return "/api/development/files/" + key

    def delete(self, key):
        with self.lock:
            self.objects.pop(key, None)
