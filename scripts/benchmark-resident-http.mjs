// Measures actual HTTP streaming, gzip, and complete comparison. Public places only.
import fs from 'node:fs/promises';
const base=new URL(process.argv[2]||'http://127.0.0.1:4181');
if(!['127.0.0.1','localhost','[::1]'].includes(base.hostname))throw Error('Use the loopback address of the resident app.');
const health=await (await fetch(new URL('/api/health?feeds=plan',base))).json();
if(health.router?.mode!=='resident')throw Error('This benchmark requires the dedicated router; it must not consume a shared provider quota.');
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
  const started=performance.now();let pending='',firstMs,plan,updates=0;
  const response=await fetch(new URL('/api/plan',base),{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},
    body:JSON.stringify({origin,destination}),signal:AbortSignal.timeout(28000)});
  if(!response.ok)throw Error(await response.text());
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
    pending+=chunk;const lines=pending.split('\n');pending=lines.pop();
    for(const line of lines)if(line){
      const event=JSON.parse(line);
      if(event.type==='error')throw Error(event.error);
      if(['preview','routes'].includes(event.type))firstMs??=Math.round(performance.now()-started);
      if(event.type==='routes')updates++;
      if(event.type==='result')plan=event.plan;
    }
  }
  if(!plan)throw Error('The stream ended without a complete result.');
  const row={name,firstMs,elapsedMs:Math.round(performance.now()-started),updates,routes:plan.routes.length,candidates:plan.consideredRoutes,
    complete:!plan.partialSearch,issues:plan.searchIssues,routingStats:plan.routingStats,encoding:response.headers.get('content-encoding')};
  results.push(row);console.log(JSON.stringify(row));
}
const output=new URL('../artifacts/resident-http-benchmark.json',import.meta.url);
await fs.mkdir(new URL('.',output),{recursive:true});
await fs.writeFile(output,JSON.stringify({measuredAt:new Date().toISOString(),location:'Loopback HTTP; dedicated graph and feeds loaded',results},null,2));
if(results.some(row=>!row.complete||!row.routes))process.exitCode=1;
