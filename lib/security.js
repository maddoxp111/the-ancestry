'use strict';
const {randomBytes,createHash,createHmac,timingSafeEqual,hkdfSync}=require('node:crypto');
const DAY=86400,ttl=365*DAY;
const cookies={admin:'__Host-ancestors-admin',family:'__Host-ancestors-family'};
const attempts=new Map();
function problem(message,status=400){return Object.assign(new Error(message),{publicMessage:message,status})}
function key(purpose){
  const root=process.env.JOURNAL_SECRET;
  if(!root||root.length<43)throw problem('Server signing key needs to be configured.',503);
  return Buffer.from(hkdfSync('sha256',root,'ancestors:server:v1',purpose,32));
}
const digest=text=>createHash('sha256').update(text).digest();
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(digest(a),digest(b));
const sign=(purpose,value)=>createHmac('sha256',key(purpose)).update(value).digest('base64url');
const password=role=>role==='admin'?process.env.ADMIN_PASSWORD:process.env.FAMILY_CODE;
function credential(req,role,value){
  if(!password(role))throw problem('Sign-in has not been configured yet.',503);
  const now=Date.now(),ip=req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||req.socket?.remoteAddress||'';
  const label=role+'|'+ip;
  for(const [k,v]of attempts)if(v.until<=now)attempts.delete(k);
  const tries=attempts.get(label)||{until:now+60000,count:0};
  if(tries.count>=8)throw problem('Wait a minute before trying again.',429);
  if(typeof value!=='string'||value.length>256||!same(value,password(role))){
    tries.count++;attempts.set(label,tries);
    throw problem('That password didn’t match.',401);
  }
  attempts.delete(label);
}
const now=()=>Math.floor(Date.now()/1000);
const signature=(role,body)=>sign('session-'+role,body+'|'+password(role));
function setSession(res,role,expire=false){
  const body=(now()+ttl)+'.'+randomBytes(20).toString('base64url');
  const value=expire?'':body+'.'+signature(role,body);
  const previous=res.getHeader('Set-Cookie')||[];
  res.setHeader('Set-Cookie',[].concat(previous,cookies[role]+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+(expire?0:ttl)));
}
function logout(res){setSession(res,'family',true);setSession(res,'admin',true)}
function session(req,res,role){
  if(!password(role))return false;
  const pair=(req.headers.cookie||'').split(/;\s*/).find(t=>t.startsWith(cookies[role]+'='));
  const token=pair?.split('=')[1]||'';
  if(!/^\d{10}\.[\w-]{27}\.[\w-]{43}$/.test(token))return false;
  const [end,salt,mac]=token.split('.');
  if(+end<=now()||!same(mac,signature(role,end+'.'+salt)))return false;
  if(+end-now()<ttl-7*DAY)setSession(res,role);
  return true;
}
function guard(req,res,role){if(!session(req,res,role))throw problem('Sign in to continue.',401)}
function route(handler,method='POST'){
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    try{
      if(req.method!==method)throw problem('Method not allowed.',405);
      const site=req.headers['sec-fetch-site'];
      if(site&&site!=='same-origin'&&!(method==='GET'&&site==='none'))throw problem('Open this page on the family site.',403);
      if(method==='POST'){
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw problem('Expected JSON.',415);
        if(req.headers.origin&&req.headers.origin!=='https://'+req.headers.host)throw problem('Use the same origin.',403);
        if(!req.body||Array.isArray(req.body)||typeof req.body!=='object')throw problem('Invalid request.');
      }
      await handler(req,res);
    }catch(err){
      if(!res.headersSent)res.status(err.publicMessage?err.status||400:503).json({error:err.publicMessage||'The archive service is temporarily unavailable. Please try again.'});
    }
  };
}
module.exports={key,problem,same,sign,credential,setSession,logout,session,guard,route};
