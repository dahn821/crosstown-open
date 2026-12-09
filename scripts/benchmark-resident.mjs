// Public landmarks only. Results time the complete bounded comparison, including
// current MTA/Citi Bike checks, with no repeated origin/destination pair.
import fs from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createCommunityAPI} from '../Backend/community-server.mjs';

const routingURL=process.argv[2];
if(!routingURL||!['127.0.0.1','localhost','[::1]'].includes(new URL(routingURL).hostname)){
  throw Error('Pass the local MOTIS plan URL. This benchmark must not consume a shared routing provider’s quota.');
}
const root=new URL('../',import.meta.url),read=async name=>{
  try{return JSON.parse(await fs.readFile(new URL(name,root),'utf8'));}
  catch(error){if(error.code!=='ENOENT'||name!=='Hosted/data/nyc-lookup.json')throw error;
    return JSON.parse(await fs.readFile(new URL('Backend/data/nyc-lookup.json',root),'utf8'));}
};
const [lookup,restaurants,subwayShapeData,stationEntranceData,busCorridorData]=await Promise.all([
  'Hosted/data/nyc-lookup.json','Backend/data/restaurants.json','Backend/data/shapes.json',
  'Backend/data/station-entrances.json','Backend/data/bus-corridors.json'].map(read));
const health=await fetch(new URL('/api/v1/health',routingURL),{signal:AbortSignal.timeout(5000)});
if(!health.ok)throw Error('Start the local MOTIS router first.');
const handle=createCommunityAPI({lookup,restaurants,subwayShapeData,stationEntranceData,busCorridorData,
  busKey:process.env.MTA_BUS_TIME_KEY||'',routingURL,resident:true});
const warmed=await (await handle(new Request('http://benchmark.local/api/health?feeds=plan'))).json();
if(warmed.feeds.subway.every(feed=>feed.stale)||warmed.feeds.bikes.stale)throw Error('Current MTA and Citi Bike reports are required.');
const place=(id,name,latitude,longitude)=>({id,name,coordinate:{latitude,longitude}});
const cases=[
 ['Penn to 96th/Lex',place('penn','Penn Station',40.7505,-73.9934),place('ues','96th and Lexington',40.785,-73.9518)],
 ['Union Square to Columbus Circle',place('union','Union Square',40.7359,-73.9906),place('columbus','Columbus Circle',40.7681,-73.9819)],
 ['Astor Place to the Met',place('astor','Astor Place',40.7301,-73.9903),place('met','Metropolitan Museum',40.7794,-73.9632)],
 ['Barclays to Times Square',place('barclays','Barclays Center',40.6826,-73.9754),place('times','Times Square',40.758,-73.9855)],
 ['Jackson Heights to Bryant Park',place('jackson','Jackson Heights',40.7466,-73.8913),place('bryant','Bryant Park',40.7536,-73.9832)]
];
const results=[];
for(const [name,origin,destination] of cases){
  const started=performance.now();
  const response=await handle(new Request('http://benchmark.local/api/plan',{
    method:'POST',body:JSON.stringify({origin,destination})}));
  const payload=await response.text(),plan=JSON.parse(payload),elapsedMs=Math.round(performance.now()-started);
  const row={...plan.routingStats,name,elapsedMs,serverMs:plan.routingStats?.elapsedMs,status:response.status,
    routes:plan.routes?.length??0,candidates:plan.consideredRoutes,complete:response.ok&&!plan.partialSearch,
    issues:plan.searchIssues,error:plan.error,responseBytes:Buffer.byteLength(payload),gzipBytes:gzipSync(payload).length};
  results.push(row);console.log(JSON.stringify(row));
}
await fs.mkdir(new URL('artifacts/',root),{recursive:true});
await fs.writeFile(new URL('artifacts/resident-route-benchmark.json',root),JSON.stringify({
  measuredAt:new Date().toISOString(),engine:warmed.router.engine,location:'Local Mac; graph and feeds already loaded',
  repeatedPairs:false,results},null,2));
if(results.some(result=>!result.complete||!result.routes))process.exitCode=1;
