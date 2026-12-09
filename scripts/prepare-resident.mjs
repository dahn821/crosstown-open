// Builds public NYC routing data outside the source tree. No credentials needed.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createReadStream,createWriteStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {spawn} from 'node:child_process';

const args=process.argv.slice(2),allowed=new Set(['--reuse-inputs','--prepare-only']);
if(args.some(arg=>!allowed.has(arg)))throw Error('Options: --reuse-inputs --prepare-only');
const base=path.resolve(process.env.CROSSTOWN_ROUTING_HOME||'.cache/motis-nyc');
const data=path.join(base,'data'),reuse=args.includes('--reuse-inputs');
const image='ghcr.io/motis-project/motis:2.11.4@sha256:594eff881d4319549387563a28dffb2ac48650df5422325a44a6c2f69f79e9b9';
const datasets=[['NYCSubway','subway','gtfs_supplemented'],['NYCTManhattan','manhattan','gtfs_m'],
  ['NYCTBrooklyn','b','gtfs_b'],['NYCTBronx','bx','gtfs_bx'],['NYCTQueens','q','gtfs_q'],
  ['NYCTStatenIsland','si','gtfs_si'],['MTABC','busco','gtfs_busco']];
await fs.mkdir(data,{recursive:true});
async function download(url,file){
  console.log('Downloading '+path.basename(file));
  const response=await fetch(url,{signal:AbortSignal.timeout(30*60000)});
  if(!response.ok)throw Error('Download failed: '+response.status+' '+url);
  const partial=file+'.partial';
  await pipeline(Readable.fromWeb(response.body),createWriteStream(partial));
  await fs.rename(partial,file);
}
const osm=path.join(data,'nyc.osm.pbf');
if(!reuse){
  try{await fs.access(osm);}catch{
    const source='https://download.bbbike.org/osm/bbbike/NewYork/';
    const response=await fetch(source+'CHECKSUM.txt',{signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error('Cannot verify the BBBike extract checksum.');
    const checksum=(await response.text()).match(/^([a-f0-9]{32})\s+\*?NewYork\.osm\.pbf\s*$/mi)?.[1];
    if(!checksum)throw Error('BBBike did not publish the expected PBF checksum.');
    await download(source+'NewYork.osm.pbf',osm);
    const hash=createHash('md5');for await(const chunk of createReadStream(osm))hash.update(chunk);
    if(hash.digest('hex')!==checksum)throw Error('OSM checksum mismatch; remove the failed extract before retrying.');
    await fs.writeFile(osm+'.source.json',JSON.stringify({url:source+'NewYork.osm.pbf',checksum,downloadedAt:new Date().toISOString()},null,2));
  }
  for(const [,name,source] of datasets)await download('https://rrgtfsfeeds.s3.amazonaws.com/'+source+'.zip',path.join(data,name+'.gtfs.zip'));
}
for(const file of ['nyc.osm.pbf',...datasets.map(([,name])=>name+'.gtfs.zip')]){
  if((await fs.stat(path.join(data,file))).size<1000)throw Error('Missing or empty routing input: '+file);
}
const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const config={server:{host:'0.0.0.0',port:9072,n_threads:2},osm:'/work/data/nyc.osm.pbf',
  timetable:{first_day:date,num_days:16,railviz:false,with_shapes:true,preprocess_max_matching_distance:250,
    datasets:Object.fromEntries(datasets.map(([tag,name])=>['us-ny-MTA-'+tag,{path:'/work/data/'+name+'.gtfs.zip',default_bikes_allowed:tag==='NYCSubway'}]))},
  street_routing:true,osr_footpath:true,geocoding:false,reverse_geocoding:false,logging:{log_level:'error'}};
await fs.writeFile(path.join(base,'import.yml'),JSON.stringify(config,null,2));
if(args.includes('--prepare-only')){console.log('Prepared import configuration: '+path.join(base,'import.yml'));process.exit(0);}
const staging='graph-next-'+Date.now();
await new Promise((resolve,reject)=>{
  const user=typeof process.getuid==='function'?['--user',process.getuid()+':'+process.getgid()]:[];
  const child=spawn('docker',['run','--rm',...user,'--volume',base+':/work',image,'/motis','import','-c','/work/import.yml','-d','/work/'+staging],{stdio:'inherit'});
  child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('MOTIS import exited with '+code)));
});
await fs.writeFile(path.join(base,staging,'crosstown-data.json'),JSON.stringify({builtAt:new Date().toISOString(),firstDay:date,numDays:16,
  engine:image,osmSource:'https://download.bbbike.org/osm/bbbike/NewYork/',scheduleSource:'https://www.mta.info/developers'},null,2));
const graph=path.join(base,'graph');
try{await fs.access(graph);await fs.rename(graph,path.join(base,'graph-previous-'+Date.now()));}catch(error){if(error.code!=='ENOENT')throw error;}
await fs.rename(path.join(base,staging),graph);
console.log('NYC graph ready: '+graph+'\nRestart the resident containers to load it. Previous graphs are retained.');
