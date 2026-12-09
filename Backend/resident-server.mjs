import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGzip,constants} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {createCommunityAPI} from './community-server.mjs';
import {rewriteBasemap} from './web-assets.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),web=path.join(root,'Web/dist');
const routingURL=process.env.CROSSTOWN_ROUTING_URL||'http://127.0.0.1:9072/api/v6/plan';
const host=process.env.CROSSTOWN_BIND||'127.0.0.1',port=Number(process.env.PORT||4173);
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
  '.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain'};
const read=async name=>{
  let file=path.join(root,'Backend/data',name);
  if(name==='nyc-lookup.json')try{await fs.access(file);}catch{file=path.join(root,'Hosted/data',name);}
  return JSON.parse(await fs.readFile(file,'utf8'));
};
const [lookup,restaurants,subwayShapeData,stationEntranceData,busCorridorData]=await Promise.all([
  'nyc-lookup.json','restaurants.json','shapes.json','station-entrances.json','bus-corridors.json'].map(read));
const api=createCommunityAPI({lookup,restaurants,subwayShapeData,stationEntranceData,busCorridorData,routingURL,
  resident:true,busKey:process.env.MTA_BUS_TIME_KEY||''});
const health=await fetch(new URL('/api/v1/health',routingURL),{signal:AbortSignal.timeout(5000)});
if(!health.ok)throw Error('Start the dedicated MOTIS router before starting the resident API.');
const warm=()=>api(new Request('http://resident.local/api/health?feeds=plan')).then(response=>response.json());
await warm();
const mapCache=new Map();

async function body(req){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>20000)throw Object.assign(Error('Request too large.'),{status:413});chunks.push(chunk);}
  return Buffer.concat(chunks);
}
async function deliver(req,res,response){
  const headers=Object.fromEntries(response.headers),compress=/\bgzip\b/i.test(req.headers['accept-encoding']||'')&&
    /^(application\/(?:json|x-ndjson|javascript)|text\/)/i.test(headers['content-type']||'');
  if(compress){headers['content-encoding']='gzip';headers.vary='Accept-Encoding';delete headers['content-length'];}
  res.writeHead(response.status,headers);
  if(!response.body){res.end();return;}
  const stream=Readable.fromWeb(response.body);
  if(compress)await pipeline(stream,createGzip({level:constants.Z_BEST_SPEED,flush:constants.Z_SYNC_FLUSH}),res);
  else await pipeline(stream,res);
}
const server=http.createServer(async(req,res)=>{
  const cancel=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)cancel.abort();});
  try{
    const url=new URL(req.url,'http://resident.local');
    if(url.pathname.startsWith('/api/')){
      const input=['GET','HEAD'].includes(req.method)?undefined:await body(req);
      const response=await api(new Request(url,{method:req.method,headers:req.headers,body:input,signal:cancel.signal}));
      await deliver(req,res,response);return;
    }
    const tile=url.pathname.match(/^\/tiles\/(\d+)\/(\d+)\/(\d+)\.png$/),basemap=url.pathname.startsWith('/basemap/');
    if(tile||basemap){
      const resource=basemap?url.pathname.slice('/basemap/'.length):null;
      if(basemap&&(resource.length>600||!/^[a-zA-Z0-9_/.%@{},+ -]+$/.test(resource)))throw Object.assign(Error('Invalid map resource.'),{status:400});
      if(tile){const [z,x,y]=tile.slice(1).map(Number);if(z>19||x>=2**z||y>=2**z)throw Object.assign(Error('Invalid tile coordinates.'),{status:400});}
      let cached=mapCache.get(url.pathname);
      if(!cached||Date.now()-cached.at>86400000){
        const remote=basemap?'https://tiles.openfreemap.org/'+resource:'https://tile.openstreetmap.org/'+tile.slice(1).join('/')+'.png';
        const upstream=await fetch(remote,{signal:AbortSignal.timeout(8000),headers:{'User-Agent':'Crosstown/0.3 (https://github.com/dahn821/crosstown-open)'}});
        if(!upstream.ok)throw Object.assign(Error('Map resource unavailable.'),{status:502});
        cached={bytes:Buffer.from(await upstream.arrayBuffer()),type:upstream.headers.get('content-type')||'application/octet-stream',at:Date.now()};
        if(mapCache.size>=512)mapCache.delete(mapCache.keys().next().value);
        mapCache.set(url.pathname,cached);
      }
      const bytes=basemap&&cached.type.includes('json')?rewriteBasemap(cached.bytes,req.headers.host):cached.bytes;
      await deliver(req,res,new Response(bytes,{headers:{'Content-Type':cached.type,'Cache-Control':'public, max-age=86400'}}));return;
    }
    const relative=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname),file=path.resolve(web,'.'+relative);
    if(!file.startsWith(web+path.sep))throw Object.assign(Error('Not found.'),{status:404});
    await deliver(req,res,new Response(await fs.readFile(file),{headers:{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}}));
  }catch(error){
    if(cancel.signal.aborted||res.destroyed)return;
    if(res.headersSent){res.destroy();return;}
    const status=error.status||(error.code==='ENOENT'?404:502);
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:status===404?'Not found.':error.message||'Service unavailable.'}));
  }
});
await new Promise((resolve,reject)=>server.once('error',reject).listen(port,host,resolve));
const updates=setInterval(()=>void warm().catch(()=>{}),15000);
console.log(`Crosstown resident app: http://${host}:${server.address().port}`);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{clearInterval(updates);server.close(()=>process.exit(0));});
