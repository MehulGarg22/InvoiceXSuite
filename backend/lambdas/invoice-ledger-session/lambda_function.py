from invoice_ledger_common import http_utils as http


def session(request):
    return {"owner": request.owner}


ROUTES = {"GET /api/session": (session, 200)}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
