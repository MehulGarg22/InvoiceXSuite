import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url)),routes=JSON.parse(readFileSync(path.join(root,'routes.json'),'utf8'));
const retained={
 'session-get':['InvoiceLedgerSessionFunction','invoice-ledger-session'],
 'invoices-fetch':['InvoiceLedgerInvoicesFunction','invoice-ledger-invoices'],
 'invoices-delete':['InvoiceLedgerDeleteFunction',null],
 'revisions-fetch':['InvoiceLedgerRevisionsFunction','invoice-ledger-revisions'],
 'assets-fetch':['InvoiceLedgerAssetsFunction','invoice-ledger-assets'],
 'presets-fetch':['InvoiceLedgerPresetsSettingsFunction','invoice-ledger-presets-settings'],
 'exports-fetch':['InvoiceLedgerExportsFunction','invoice-ledger-exports'],
 'originals-fetch':['InvoiceLedgerOriginalsFunction','invoice-ledger-originals'],
 'import-file':['InvoiceLedgerImportFunction','invoice-ledger-import'],
 'backup-manifest':['InvoiceLedgerBackupMaintenanceFunction','invoice-ledger-backup-maintenance'],
 'trash-fetch':['InvoiceLedgerTrashFetchFunction',null],
 'trash-restore':['InvoiceLedgerTrashRestoreFunction',null],
 'trash-delete':['InvoiceLedgerTrashDeleteFunction',null],
 'cases-fetch':['MsmepetitionsCases','msmepetitions-cases'],
 'recoveries-fetch':['MsmepetitionsRecovery','msmepetitions-recovery']
};
const pascal=folder=>folder.split('-').map(s=>s[0].toUpperCase()+s.slice(1)).join('');
const operations=routes.map(route=>({...route,stack:/^(cases|recoveries)-/.test(route.folder)?'msme':'invoice',logicalId:retained[route.folder]?.[0]??'NyayDesk'+pascal(route.folder)+'Function'}));
for(const [name,stack] of [['template','invoice'],['msmepetitions-template','msme']]){
 const file=path.join(root,'../infrastructure',name+'.yaml');
 let yaml=readFileSync(file,'utf8').replaceAll('\r\n','\n');
 // Preserve all non-function resources and their logical identifiers.
 yaml=yaml.replace(/^  \w+:\n    Type: AWS::Serverless::(?:Function|LayerVersion)\n[\s\S]*?(?=^  \w+:|^Outputs:|$(?![\s\S]))/gm,'');
 if(stack==='invoice'&&!yaml.includes('        CustomErrorResponses:'))yaml=yaml.replace('        DefaultRootObject: index.html', '        DefaultRootObject: index.html\n        CustomErrorResponses:\n          - {ErrorCode: 403, ResponseCode: 200, ResponsePagePath: /index.html, ErrorCachingMinTTL: 0}\n          - {ErrorCode: 404, ResponseCode: 200, ResponsePagePath: /index.html, ErrorCachingMinTTL: 0}');
 if(stack==='invoice')yaml=yaml.replace('    Architectures: [x86_64]\n','').replace('Runtime: python3.13','Runtime: nodejs24.x').replace('Handler: lambda_function.lambda_handler','Handler: index.handler');
 if(stack==='invoice'&&!yaml.includes('  NyayDeskOperationsLog:'))yaml=yaml.replace(/^Outputs:/m, "  NyayDeskOperationsLog:\n    Type: AWS::Logs::LogGroup\n    Properties:\n      LogGroupName: !Sub '/aws/lambda/invoice-ledger-operations-$"+"{InvoiceLedgerSuffix}'\n      RetentionInDays: 14\n\nOutputs:");
 yaml=yaml.replace(/(    Type: AWS::Serverless::Api\n    Properties:\n)(?!      MergeDefinitions:)/g, "$1      MergeDefinitions: true\n      DefinitionBody: {swagger: '2.0', info: {title: NyayDesk, version: '1.0'}, paths: {}}\n");
 const definition={swagger:'2.0',info:{title:'NyayDesk',version:'1.0'},paths:{}};
 for(const operation of operations.filter(r=>r.stack===stack)){
  const methods=definition.paths[operation.path]??={};
  const integrate=()=>({type:'aws_proxy',httpMethod:'POST',uri:{'Fn::Sub':'arn:'+String.fromCharCode(36)+'{AWS::Partition}:apigateway:'+String.fromCharCode(36)+'{AWS::Region}:lambda:path/2015-03-31/functions/'+String.fromCharCode(36)+'{'+operation.logicalId+'.Arn}/invocations'}});
  methods[operation.method.toLowerCase()]={responses:{'200':{description:'Success'}},security:[{[stack==='invoice'?'CognitoUserPools':'CaseUsers']:[]}],'x-amazon-apigateway-integration':integrate()};
  if(!methods.options)methods.options={responses:{'204':{description:'Preflight'}},security:[],'x-amazon-apigateway-integration':integrate()};
 }
 yaml=yaml.replace(/^      DefinitionBody:.*$/m,()=> '      DefinitionBody: '+JSON.stringify(definition));
 yaml=yaml.replace(/^        DefaultAuthorizer:.*\n/gm,'');
 let blocks='';const preflights=new Set();
 for(const operation of operations.filter(r=>r.stack===stack)){
  const {folder,path:routePath,method,logicalId}=operation,recovery=folder.startsWith('recoveries-'),suffix=stack==='invoice'?'InvoiceLedgerSuffix':'Suffix',api=stack==='invoice'?'InvoiceLedgerApi':'MsmepetitionsApi',role=stack==='invoice'?'InvoiceLedgerLambdaRole':recovery?'MsmepetitionsRecoveryRole':'MsmepetitionsRole',name=retained[folder]?.[1]??(stack==='invoice'?'invoice-ledger-':'msmepetitions-')+folder;
  blocks+='  '+logicalId+':\n    Type: AWS::Serverless::Function\n    Properties:\n      Runtime: nodejs24.x\n      Architectures: [x86_64]\n      Handler: index.handler\n      Role: !GetAtt '+role+'.Arn\n      CodeUri: ../backend/'+folder+'/\n';
  if(retained[folder]?.[1]!==null)blocks+='      FunctionName: !Sub \''+name+'-$'+'{'+suffix+'}\'\n';
  blocks+='      Timeout: '+(folder.startsWith('import-')||folder.startsWith('backup-')||folder.endsWith('-restore')?25:12)+'\n      MemorySize: '+(folder.startsWith('import-')?512:384)+'\n';
  if(stack==='invoice')blocks+='      LoggingConfig:\n        LogGroup: !Ref NyayDeskOperationsLog\n';
  if(stack==='msme')blocks+='      LoggingConfig:\n        LogGroup: !Ref '+(recovery?'MsmepetitionsRecoveryLog':'MsmepetitionsLog')+'\n      Environment:\n        Variables:\n          '+(recovery?'MSME_RECOVERY_TABLE':'INVOICE_LEDGER_TABLE')+': !Ref '+(recovery?'MsmepetitionsRecoveryTable':'MsmepetitionsTable')+'\n          INVOICE_LEDGER_CLIENT_ID: !Ref ExternalCognitoClientId\n          INVOICE_LEDGER_ORIGIN: !Sub \''+'$'+'{FrontendOrigin},$'+'{CloudFrontOrigin},http://localhost:3000\'\n';
  blocks+='      Events:\n        Operation:\n          Type: Api\n          Properties:\n            RestApiId: !Ref '+api+'\n            Path: \''+routePath+'\'\n            Method: '+method+'\n';
  if(!preflights.has(routePath)){preflights.add(routePath);blocks+='        Preflight:\n          Type: Api\n          Properties:\n            RestApiId: !Ref '+api+'\n            Path: \''+routePath+'\'\n            Method: OPTIONS\n';}
  blocks+='\n';
 }
 yaml=yaml.replace(/^Outputs:/m,blocks+'Outputs:');writeFileSync(file,yaml);
 writeFileSync(path.join(root,name+'.yaml'),'# Generated by generate-templates.mjs. Preserve stateful logical IDs.\n'+yaml.replaceAll('CodeUri: ../backend/','CodeUri: ./'));
}
writeFileSync(path.join(root,'operations.json'),JSON.stringify(operations,null,2)+'\n');
console.log('Generated '+operations.length+' independent operations in the two existing stacks.');
