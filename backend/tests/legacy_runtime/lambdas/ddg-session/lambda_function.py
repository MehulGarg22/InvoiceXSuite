from ddg_common.http_utils import dispatch


def session(request):
    return {"owner": request.owner}


ROUTES = {"GET /api/session": (session, 200)}


def lambda_handler(event, context):
    return dispatch(event, ROUTES)
