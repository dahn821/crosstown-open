import fs from 'node:fs';
import {busID,busStopID,busStopName} from './feeds.mjs';

let bundled={stops:{},routes:{}};
try{bundled=JSON.parse(fs.readFileSync(new URL('./data/bus-corridors.json',import.meta.url),'utf8'));}catch{}
const meters=(a,b)=>Math.hypot((a.latitude-b.latitude)*111200,(a.longitude-b.longitude)*84200);
const coordinate=stop=>({latitude:stop.latitude,longitude:stop.longitude});
const bad=message=>Object.assign(Error(message),{status:400});
function pathProjector(points){
  const path=points.map(([lat,lon])=>({x:lon*84200,y:lat*111200})),along=[0];
  for(let i=1;i<path.length;i++)along.push(along[i-1]+Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y));
  return point=>{
    const x=point.longitude*84200,y=point.latitude*111200;
    let result={position:0,distance:Infinity};
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y,length2=dx*dx+dy*dy;
      const t=length2?Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/length2)):0;
      const distance=Math.hypot(x-a.x-t*dx,y-a.y-t*dy);
      if(distance<result.distance)result={distance,position:along[i-1]+t*Math.sqrt(length2)};
    }
    return result;
  };
}

export function createBusCorridorCatalog(data=bundled){
  const routes=new Map(Object.entries(data.routes).map(([line,route])=>[busID(line),{...route,line}]));
  return {routes,stops:data.stops,source:data.source,retrievedAt:data.retrievedAt};
}
const defaultCatalog=createBusCorridorCatalog();
const catalogFor=store=>store.busCorridors??defaultCatalog;
const station=(catalog,id)=>{
  const stop=catalog.stops[id];
  return stop?{id,gtfsId:id,stationId:id,vehicleMode:'BUS',distance:0,name:busStopName(stop.name),coordinate:coordinate(stop),lat:stop.latitude,lon:stop.longitude}:null;
};

export function busCorridorQuery(params){
  const line=params.get('line');
  if(!line||line.length>30||!/^[A-Z0-9+ -]+$/i.test(line))throw bad('Choose a bus route.');
  const fromStop=params.get('fromStop'),toStop=params.get('toStop');
  if([fromStop,toStop].some(id=>id&&(id.length>100||!/^[A-Z0-9_ :+-]+$/i.test(id))))throw bad('Choose valid bus stops.');
  let near;
  if(params.has('lat')||params.has('lon')){
    near={latitude:Number(params.get('lat')),longitude:Number(params.get('lon'))};
    if(!params.has('lat')||!params.has('lon')||!Number.isFinite(near.latitude)||!Number.isFinite(near.longitude)||
      near.latitude<40.48||near.latitude>40.96||near.longitude< -74.36||near.longitude> -73.67)throw bad('Choose a bus stop in New York City.');
  }
  return {line,fromStop:fromStop&&busStopID(fromStop),toStop:toStop&&busStopID(toStop),near};
}

export function busCorridor(store,query,now=Date.now()){
  const catalog=catalogFor(store),base=catalog.routes.get(busID(query.line));
  if(!base)return {line:query.line,lines:[],departures:[],network:{segments:[],stations:[]},feedStatus:store.status(),notice:'Route pattern unavailable. Live vehicles can still be viewed for this line.'};
  const seeds=[];
  for(const pattern of base.patterns){
    let a=query.fromStop?pattern.stops.indexOf(query.fromStop):-1;
    if(a<0&&!query.fromStop&&query.near){
      let nearest=Infinity;
      pattern.stops.forEach((id,index)=>{const stop=catalog.stops[id],d=stop?meters(query.near,stop):Infinity;if(d<nearest){nearest=d;a=index;}});
    }
    if(a<0)continue;
    let b=query.toStop?pattern.stops.indexOf(query.toStop):Math.min(pattern.stops.length-1,a+14);
    if(!query.toStop&&b-a<2){b=pattern.stops.length-1;a=Math.max(0,b-14);}
    if(b<=a)continue;
    seeds.push({pattern,a,b,distance:query.near?meters(query.near,catalog.stops[pattern.stops[a]]):0});
  }
  seeds.sort((a,b)=>a.distance-b.distance||b.b-b.a-(a.b-a.a));
  const seed=seeds[0];
  if(!seed)return {line:base.line,lines:[],departures:[],network:staticBusNetwork(store,base.line),feedStatus:store.status(),notice:'Choose a stop along this route to compare nearby buses.'};
  const ids=seed.pattern.stops.slice(seed.a,seed.b+1);
  const start=station(catalog,ids[0]),end=station(catalog,ids.at(-1));
  const project=pathProjector(seed.pattern.points),offset=project(start.coordinate).position,length=project(end.coordinate).position-offset;
  const segment=clipPath(seed.pattern.points,start.coordinate,end.coordinate);
  const latitudes=segment.map(p=>p[0]),longitudes=segment.map(p=>p[1]);
  const box=[Math.min(...longitudes)-.004,Math.min(...latitudes)-.003,Math.max(...longitudes)+.004,Math.max(...latitudes)+.003];
  const projections=new Map();
  function projection(id){
    if(projections.has(id))return projections.get(id);
    const stop=catalog.stops[id];
    if(!stop||stop.longitude<box[0]||stop.longitude>box[2]||stop.latitude<box[1]||stop.latitude>box[3]){projections.set(id,null);return null;}
    const p=project(stop);p.position-=offset;
    const match=p.distance<=45&&p.position>=-250&&p.position<=length+300?p:null;
    projections.set(id,match);return match;
  }
  const related=[];
  for(const route of catalog.routes.values()){
    let best;
    for(const pattern of route.patterns){
      const matches=pattern.stops.flatMap((id,index)=>{const p=projection(id);return p?[{id,index,...p}]:[];});
      if(matches.length<2)continue;
      if(matches.some((match,i)=>i&&match.position<matches[i-1].position-20))continue;
      const pickups=matches.filter(match=>!pattern.pickupStops||pattern.pickupStops.includes(match.id));
      const drops=matches.filter(match=>!pattern.dropOffStops||pattern.dropOffStops.includes(match.id));
      if(!pickups.length||!drops.length)continue;
      const first=pickups.reduce((a,b)=>Math.abs(a.position)<=Math.abs(b.position)?a:b);
      const last=drops.reduce((a,b)=>Math.abs(length-a.position)<=Math.abs(length-b.position)?a:b);
      if(first.index>=last.index)continue;
      const access=Math.abs(first.position),egress=Math.abs(length-last.position);
      if(route!==base&&(access>800||egress>300||access+egress>Math.max(250,length*.3)))continue;
      const score=access+egress;
      if(!best||score<best.score)best={pattern,first,last,score,matches};
    }
    if(best)related.push({route,...best});
  }
  const selected=related.find(item=>item.route===base);
  if(!selected)related.unshift({route:base,pattern:seed.pattern,first:{id:ids[0]},last:{id:ids.at(-1)},score:0});
  related.sort((a,b)=>Number(b.route===base)-Number(a.route===base)||a.route.line.localeCompare(b.route.line,undefined,{numeric:true}));
  const lines=related.slice(0,16).map(item=>{
    let board=station(catalog,item.first.id);
    const alight=station(catalog,item.last.id);
    // A shared street is not proof that every bus stops at the same pole.
    // Every displayed countdown must come from a live report for its own stop.
    const choices=item.pattern.stops.flatMap(id=>{const p=projection(id);return p&&Math.abs(p.position)<=800&&(!item.pattern.pickupStops||item.pattern.pickupStops.includes(id))?[station(catalog,id)]:[];})
      .sort((a,b)=>meters(start.coordinate,a.coordinate)-meters(start.coordinate,b.coordinate));
    const all=store.departures(choices,now,{mode:'bus',line:item.route.line,limit:Infinity});
    const valid=all.filter(row=>!store.connection||store.connection({line:item.route.line,tripId:row.tripId,fromStop:row.stop.id,toStop:alight.id,readyAt:now,kind:'bus'}));
    const first=choices.find(stop=>valid.some(row=>busStopID(row.stop.id)===stop.id));
    if(first)board=first;
    const available=valid.filter(row=>busStopID(row.stop.id)===board.id).slice(0,3);
    return {line:item.route.line,directionIds:[item.pattern.directionId],headsign:item.pattern.headsign,
      boardingStop:{id:board.id,name:board.name,coordinate:board.coordinate},alightingStop:{id:alight.id,name:alight.name,coordinate:alight.coordinate},
      sameBoardingStop:board.id===start.id,sameAlightingStop:alight.id===end.id,departures:available};
  });
  return {line:base.line,from:start,to:end,lines,departures:lines.flatMap(item=>item.departures),
    network:{segments:segment.length>=2?[{line:base.line,color:'2262AA',points:segment}]:[],stations:ids.map(id=>station(catalog,id)).filter(Boolean)},
    generatedAt:new Date(now).toISOString(),feedStatus:store.status(),source:catalog.source,dataUpdatedAt:catalog.retrievedAt,
    notice:'Lines share this direction and stretch of road. Check each line’s boarding stop. Bus markers are reported GPS; arrivals are Bus Time predictions.'};
}

function clipPath(points,from,to){
  const nearest=coordinate=>points.reduce((best,p,index)=>{const distance=meters(coordinate,{latitude:p[0],longitude:p[1]});return distance<best.distance?{index,distance}:best;},{index:0,distance:Infinity}).index;
  const a=nearest(from),b=nearest(to);
  return b>a?points.slice(a,b+1):[];
}

export function staticBusNetwork(store,line){
  const catalog=store.busCorridors;
  if(!catalog)return null;
  const route=catalog.routes.get(busID(line));
  if(!route)return null;
  const seen=new Set(),paths=route.patterns.filter(pattern=>{const key=JSON.stringify(pattern.points);if(seen.has(key))return false;seen.add(key);return true;});
  return {segments:paths.map(pattern=>({line:route.line,color:'2262AA',points:pattern.points})),
    stations:[...new Set(route.patterns.flatMap(pattern=>pattern.stops))].map(id=>station(catalog,id)).filter(Boolean),unmatchedSegments:0};
}
