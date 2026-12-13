import {z} from 'zod';
export const fail=(status,message)=>Object.assign(new Error(message),{status});
export const missing=record=>!record||record._deleted||record._deleting||record._restore;
export function record(value){if(missing(value))throw fail(404,'Record not found.');return value;}
export const publicRecord=value=>Object.fromEntries(Object.entries(value).filter(([key])=>!key.startsWith('_')));
export const stamp=ctx=>ctx.clock().toISOString();
export function nextVersion(version){if(!Number.isSafeInteger(version)||version<0||version>=Number.MAX_SAFE_INTEGER)throw fail(409,'This record needs review before it can be updated.');return version+1;}
export function body(request,schema){return schema.parse(request.body);}
export function createHandler(operation,route,domain='invoices',overrides={}){
  return async event=>{
    const env=overrides.env??process.env,clock=overrides.clock??(()=>new Date());
    const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Vary:'Origin','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS'};
    const reply=(statusCode,payload)=>({statusCode,headers,body:payload===undefined?'':JSON.stringify(payload)});
    const incoming=Object.fromEntries(Object.entries(event.headers??{}).map(([key,value])=>[key.toLowerCase(),value]));
    const origin=incoming.origin;
    if(origin){if(origin==='*'||!(env.INVOICE_LEDGER_ORIGIN??'').split(',').map(s=>s.trim()).includes(origin))return reply(403,{detail:'Origin is not allowed.'});headers['Access-Control-Allow-Origin']=origin;}
    if(event.httpMethod==='OPTIONS')return reply(204);
    if(event.httpMethod&&event.httpMethod!==route.method)return reply(405,{detail:'This action is not available.'});
    const claims=event.requestContext?.authorizer?.claims;
    const expiry=typeof claims?.exp==='string'&&/^[A-Za-z]{3} /.test(claims.exp)?Date.parse(claims.exp):Number(claims?.exp)*1000;
    if(claims?.token_use!=='id'||!claims.aud||claims.aud!==env.INVOICE_LEDGER_CLIENT_ID||!Number.isFinite(expiry)||expiry<=clock().getTime()||typeof claims.sub!=='string'||!/^[-a-zA-Z0-9_]{1,128}$/.test(claims.sub))return reply(401,{detail:'Sign in to continue.'});
    try{
      let content=Buffer.alloc(0),data={};
      if(typeof event.body==='string'){
        if(event.body.length>8*1024*1024)throw fail(413,'Request is too large.');
        if(event.isBase64Encoded && !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(event.body))throw fail(422,'Invalid request encoding.');
        content=Buffer.from(event.body,event.isBase64Encoded?'base64':'utf8');
        if(content.length>6*1024*1024)throw fail(413,'Request is too large.');
        if(!incoming['content-type']?.toLowerCase().startsWith('multipart/form-data'))data=content.length?JSON.parse(content.toString('utf8')):{};
      }else if(event.body!==undefined&&event.body!==null){if(typeof event.body!=='object'||Array.isArray(event.body))throw fail(422,'Invalid request.');data=event.body;content=Buffer.from(JSON.stringify(data));if(content.length>6*1024*1024)throw fail(413,'Request is too large.');}
      const params=event.pathParameters??{};
      for(const [key,value] of Object.entries(params))if(key!=='collection'&&(typeof value!=='string'||!/^[-a-zA-Z0-9_]{1,80}$/.test(value)))throw fail(422,'Invalid record identifier.');
      for(const name of route.path.matchAll(/{([^}]+)}/g))if(!params[name[1]])throw fail(422,'Missing record identifier.');
      const dependencies=(overrides.repository||route.folder==='session-get')?overrides:await overrides.dependencies(env,domain);
      const ctx={...dependencies,env,clock,owner:claims.sub,path:params,query:event.queryStringParameters??{},body:data,content,headers:incoming};
      const result=await operation(ctx);
      return reply(route.status??(route.method==='DELETE'?204:200),result);
    }catch(error){
      if(error instanceof z.ZodError)return reply(422,{detail:'Check the entered values.',fields:error.issues.map(issue=>({path:['body',...issue.path],message:issue.message}))});
      const conflict=error.name==='ConditionalCheckFailedException'||error.CancellationReasons?.some(reason=>reason.Code==='ConditionalCheckFailed');
      const status=error.status??(error instanceof SyntaxError?422:conflict?409:500);
      return reply(status,{detail:status===500?'This action could not be completed. Please try again.':conflict?'This record changed. Reload and try again.':error.message});
    }
  };
}
