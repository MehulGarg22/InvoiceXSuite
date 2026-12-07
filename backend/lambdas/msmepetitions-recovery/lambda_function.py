from invoice_ledger_common.msmerecoveries import ROUTES, dispatch

def lambda_handler(event, context):
    return dispatch(event)
