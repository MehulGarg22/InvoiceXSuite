from uuid import uuid4

from ddg_common import http_utils as http
from ddg_common.models import Preset, PresetRequest, Settings, serialize
from ddg_common.storage import now


def list_presets(request):
    return http.listing(http.repository(), request.owner, "PRESET#", request.query.get("cursor"))


def create_preset(request):
    body = request.body(PresetRequest)
    preset = Preset(**body.model_dump(), id=str(uuid4()), createdAt=now())
    return http.repository().put(request.owner, f"PRESET#{preset.id}", serialize(preset), create=True)


def delete_preset(request):
    repo = http.repository()
    key = "PRESET#" + request.path["preset_id"]
    repo.delete(request.owner, key, http.get_record(repo, request.owner, key))


def get_settings(request):
    return http.repository().get(request.owner, "SETTINGS") or serialize(Settings())


def update_settings(request):
    return http.repository().put(request.owner, "SETTINGS", serialize(request.body(Settings)))


ROUTES = {
    "GET /api/presets": (list_presets, 200),
    "POST /api/presets": (create_preset, 201),
    "DELETE /api/presets/{preset_id}": (delete_preset, 204),
    "GET /api/settings": (get_settings, 200),
    "PUT /api/settings": (update_settings, 200),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
