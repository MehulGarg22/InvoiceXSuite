from invoice_ledger_common.msmepetitions import ROUTES, dispatch

def lambda_handler(event, context):
    return dispatch(event)
