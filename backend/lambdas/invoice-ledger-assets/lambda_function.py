from invoice_ledger_common import http_utils as http
from invoice_ledger_common.models import AssetRequest, serialize
from invoice_ledger_common.operations import complete, delete_asset, download, pending, public_file

RESOURCE = "/api/assets/{asset_id}"


def asset_key(request):
    return "ASSET#" + request.path["asset_id"]


def list_assets(request):
    page = http.listing(http.repository(), request.owner, "ASSET#", request.query.get("cursor"), exclude_archived=True)
    return {**page, "items": [public_file(item) for item in page["items"]]}


def create_asset(request):
    return pending(request.owner, serialize(request.body(AssetRequest)))


def complete_asset(request):
    return complete(request.owner, asset_key(request))


def download_asset(request):
    return download(request.owner, asset_key(request))


def remove_asset(request):
    delete_asset(request.owner, asset_key(request))


ROUTES = {
    "GET /api/assets": (list_assets, 200),
    "POST /api/assets": (create_asset, 201),
    f"POST {RESOURCE}/complete": (complete_asset, 200),
    f"GET {RESOURCE}/download": (download_asset, 200),
    f"DELETE {RESOURCE}": (remove_asset, 204),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
