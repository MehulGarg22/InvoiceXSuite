from uuid import uuid4

from pydantic import Field

from invoice_ledger_common import http_utils as http
from invoice_ledger_common.models import Preset, PresetRequest, Settings, serialize
from invoice_ledger_common.operations import validate_assets
from invoice_ledger_common.storage import now


class SettingsUpdate(Settings):
    version: int = Field(strict=True, ge=0, lt=2**53 - 1)


def list_presets(request):
    return http.listing(http.repository(), request.owner, "PRESET#", request.query.get("cursor"))


def create_preset(request):
    body = request.body(PresetRequest)
    validate_assets(request.owner, body)
    preset = Preset(**body.model_dump(), id=str(uuid4()), createdAt=now())
    return http.repository().put(request.owner, f"PRESET#{preset.id}", serialize(preset), create=True)


def delete_preset(request):
    repo, owner = http.repository(), request.owner
    key = "PRESET#" + request.path["preset_id"]
    existing = repo.get(owner, key)
    if existing is not None:
        repo.delete(owner, key, existing)


def get_settings(request):
    return http.repository().get(request.owner, "SETTINGS") or serialize(Settings())


def update_settings(request):
    repo, owner = http.repository(), request.owner
    body = request.body(SettingsUpdate)
    updated = {**serialize(body), "version": body.version + 1}
    if not body.version:
        return repo.put(owner, "SETTINGS", updated, create=True)
    return repo.put(owner, "SETTINGS", updated, version=body.version)


ROUTES = {
    "GET /api/presets": (list_presets, 200),
    "POST /api/presets": (create_preset, 201),
    "DELETE /api/presets/{preset_id}": (delete_preset, 204),
    "GET /api/settings": (get_settings, 200),
    "PUT /api/settings": (update_settings, 200),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
