import {readFileSync} from 'node:fs';
const [file,domain]=process.argv.slice(2);
if(!file||!['invoice','msme'].includes(domain))throw Error('Provide the processed-template JSON file and invoice or msme.');
const raw=JSON.parse(readFileSync(file,'utf8')),template=raw.TemplateBody??raw,api=domain==='invoice'?'InvoiceLedgerApi':'MsmepetitionsApi',authorizer=domain==='invoice'?'CognitoUserPools':'CaseUsers',body=template.Resources?.[api]?.Properties?.Body;
const routes=JSON.parse(readFileSync(new URL('./operations.json',import.meta.url),'utf8')).filter(r=>r.stack===domain);
if(body?.securityDefinitions?.[authorizer]?.['x-amazon-apigateway-authorizer']?.type!=='cognito_user_pools')throw Error('Missing Cognito user-pool authorizer.');
for(const route of routes){
 const method=body.paths?.[route.path]?.[route.method.toLowerCase()];
 if(!method?.['x-amazon-apigateway-integration']?.uri)throw Error('Missing Lambda integration: '+route.method+' '+route.path);
 if(method.security?.length!==1||method.security[0][authorizer]?.length!==0)throw Error('Cognito ID-token protection is missing or has OAuth scopes: '+route.path);
 const options=body.paths[route.path].options;
 if(!options?.['x-amazon-apigateway-integration']?.uri||options.security?.length)throw Error('Public preflight is missing: '+route.path);
}
console.log('Processed '+domain+' API passed: '+routes.length+' protected operations and public preflights.');
