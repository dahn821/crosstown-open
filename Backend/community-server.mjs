import {FeedStore,lineFeeds,subwayFeeds} from './feeds.mjs';
import {createPlaceSearch} from './places.mjs';
import {route,configureRoutingData,validateRequest} from './otp.mjs';
import {communityRoutingURL,createTransitousSearch} from './transitous.mjs';
import {vehicleQuery,vehicleResponse} from './vehicles.mjs';
import {busLineStops} from './bus-trip-shapes.mjs';
import {vehicleTrip,vehicleTripQuery} from './vehicle-trip.mjs';
import {ridePrediction,rideQuery} from './ride.mjs';
import {bikeStationSnapshot} from './citi-bike.mjs';
import {nearbySubwayBoard,stationRadius} from './subway-stations.mjs';
import {stationEntranceIndex} from './station-guidance.mjs';
import {nearbyBusBoard,busStopRadius} from './bus-stops.mjs';
import {createBusCorridorCatalog,busCorridor,busCorridorQuery} from './bus-corridors.mjs';

const meters=(a,b)=>Math.hypot((a.latitude-b.latitude)*111200,(a.longitude-b.longitude)*84200);
const withinNYC=point=>Number.isFinite(point.latitude)&&Number.isFinite(point.longitude)&&point.latitude>=40.48&&point.latitude<=40.94&&point.longitude>=-74.27&&point.longitude<=-73.67;
const privateHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, noarchive'};
const json=(value,status=200)=>Response.json(value,{status,headers:privateHeaders});
const planStreamType='application/x-ndjson';
const planError=error=>error.message||'The route service is unavailable.';

function streamPlan(request,run){
 const canceled=new AbortController(),signal=AbortSignal.any([request.signal,canceled.signal]);
 const encoder=new TextEncoder();
 const body=new ReadableStream({
   async start(controller){
     let open=true;
     const send=event=>{
       if(open&&!canceled.signal.aborted)controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));
     };
     try{
       const plan=await run(signal,route=>send({type:'preview',route}),plan=>send({type:'routes',plan}));
       send({type:'result',plan});
     }catch(error){send({type:'error',error:planError(error)});}
     finally{open=false;if(!canceled.signal.aborted)controller.close();}
   },
   cancel(){canceled.abort();}
 });
 return new Response(body,{headers:{...privateHeaders,'Content-Type':planStreamType}});
}

export function createCommunityAPI({lookup,restaurants,busKey='',subwayShapeData,stationEntranceData,busCorridorData,beforeRequest=async()=>{},fetcher=fetch,contact='https://github.com/dahn821/crosstown-open',routingURL=communityRoutingURL,resident=false}={}){
 const dedicated=new URL(routingURL).href!==communityRoutingURL;
 const routerInfo={engine:dedicated?'MOTIS 2 / dedicated NYC':'MOTIS 2 / Transitous',mode:dedicated?'resident':'community'};
 configureRoutingData({stations:lookup.stationStructures,index:lookup.index});
 const store=new FeedStore({tripIndex:lookup.index,stationStructures:lookup.stationStructures,busStops:lookup.busStops,subwayShapeData,busKey,fetcher}),cache=new Map();
 if(stationEntranceData)store.stationEntrances=stationEntranceIndex(stationEntranceData);
 if(busCorridorData)store.busCorridors=createBusCorridorCatalog(busCorridorData);
 const subwayRoutes=Object.entries(lookup.index.routes||{}).map(([shortName,route])=>({shortName,color:route.route_color}));
 const transitStops=[...Object.entries(lookup.index.stops).map(([id,stop])=>({gtfsId:'nyct:'+id,name:stop.name,lat:stop.latitude,lon:stop.longitude,vehicleMode:'SUBWAY',routes:subwayRoutes})),...lookup.busStops.map(stop=>({...stop,vehicleMode:'BUS',routes:[]}))];
 const landmarks=[{id:'penn',name:'Penn Station',neighborhood:'Midtown West',coordinate:{latitude:40.7505,longitude:-73.9934},selectable:true},{id:'ues',name:'96 St & Lexington Ave',neighborhood:'Upper East Side',coordinate:{latitude:40.785,longitude:-73.9518},selectable:true}];
 const places=createPlaceSearch({restaurants:restaurants.restaurants,landmarks,dataUpdatedAt:restaurants.dataUpdatedAt,fetcher});
 const loaders=new Map([
   ...subwayFeeds.map(feed=>[feed,()=>store.refreshSubway(feed)]),
   ['bus',()=>store.refreshBus()],['busVehicles',()=>store.refreshBusVehicles()],['bikes',()=>store.refreshBikes()]
 ]);
 const activeFeeds=new Map(),checkedAt=new Map();
 let activePlans=0;
 let providerActive=0,pausedUntil=0;
 const providerQueue=[];
 const busy=()=>Object.assign(Error('Community routing is busy. Please try again shortly.'),{status:429});
 function runProviderRequest(task,signal){
   const result=new Promise((resolve,reject)=>providerQueue.push({task,signal,resolve,reject}));
   drainProviderQueue();
   return result;
 }
 function drainProviderQueue(){
   while(providerActive<2&&providerQueue.length){
     const {task,signal,resolve,reject}=providerQueue.shift();
     providerActive++;
     const run=async()=>{
       signal?.throwIfAborted();
       if(Date.now()<pausedUntil)throw busy();
       await beforeRequest(signal);
       signal?.throwIfAborted();
       if(Date.now()<pausedUntil)throw busy();
       return task();
     };
     void run().then(resolve,reject).finally(()=>{providerActive--;drainProviderQueue();});
   }
 }
 function pauseProvider(retryAfter){
   const now=Date.now(),delay=retryAfter==null?30000:/^\d+$/.test(retryAfter)?Number(retryAfter)*1000:Date.parse(retryAfter)-now;
   pausedUntil=Math.max(pausedUntil,now+(Number.isFinite(delay)?Math.max(1000,delay):30000));
 }
 async function feeds(names=loaders.keys(),timeout=4500,minInterval=25000){
   names=[...names];
   const updates=[];
   for(const name of names){
     let job=activeFeeds.get(name);
     if(!job&&Date.now()-(checkedAt.get(name)||0)>minInterval){
       job=loaders.get(name)().finally(()=>{checkedAt.set(name,Date.now());activeFeeds.delete(name);});
       activeFeeds.set(name,job);
     }
     if(job)updates.push(job);
   }
   if(!updates.length)return;
   const updated=Promise.allSettled(updates);
   // A resident process finishes refreshes in the background. A search may
   // use the existing reports while they are still within the freshness limit.
   // Serverless requests keep awaiting updates because execution can freeze
   // after the response is sent.
   if(resident&&names.every(name=>name==='bikes'?!store.status().bikes.stale:!store.freshness(name).stale))return;
   let timer;
   await Promise.race([updated,new Promise(resolve=>{
     timer=setTimeout(resolve,timeout);timer.unref?.();
   })]).finally(()=>clearTimeout(timer));
 }
 return async function handle(request){
  try{
   const url=new URL(request.url),pathname=url.pathname.replace(/^\/\.netlify\/functions\/api(?=\/)/,'/api');
   if(pathname==='/api/ready')return json({ready:true});
   if(pathname==='/api/places'&&request.method==='GET')return json(await places(url.searchParams.get('q'),{directoryOnly:url.searchParams.get('directory')==='1',broad:url.searchParams.get('broad')==='1'}));
   if(pathname==='/api/bus-corridor'&&request.method==='GET'){
     const query=busCorridorQuery(url.searchParams);
     await feeds(['bus']);
     return json(busCorridor(store,query));
   }
   if((pathname==='/api/ride'||pathname==='/api/vehicle-trip')&&request.method==='GET'){
     const tracking=pathname==='/api/vehicle-trip';
     const query=(tracking?vehicleTripQuery:rideQuery)(url.searchParams);
     await feeds(tracking&&query.feed==='bus'?['bus','busVehicles']:[query.feed],4500,tracking&&query.feed!=='bus'?15000:25000);
     return json(tracking?await vehicleTrip(store,query):ridePrediction(store,query));
   }
   if(pathname==='/api/health'&&request.method==='GET'){
     if(url.searchParams.get('feeds')==='plan')await feeds([...subwayFeeds,'bus','bikes']);
     else if(url.searchParams.get('feeds')!=='0')await feeds();
     return json({service:'Crosstown',version:'0.3.0',router:{ready:true,message:'Street routing with current MTA and Citi Bike checks.',...routerInfo},feeds:store.status(),coverage:'New York City, five boroughs',localSetupAvailable:false,community:dedicated?undefined:{requestLimit:600,windowHours:24,source:'https://transitous.org/sources/'}});
   }
   if(pathname==='/api/plan'&&request.method==='POST'){
     const text=await request.text();if(text.length>20000)return json({error:'Request too large.'},413);
     let input;try{input=JSON.parse(text);}catch{return json({error:'Invalid route request.'},400);}
     const {preferences}=validateRequest(input);
     if(activePlans>=2)return json({error:'Several routes are being checked. Please try again shortly.'},429);
     const run=async(signal,onPreview,onProgress)=>{
       activePlans++;
       try{
         const deadline=AbortSignal.any([signal,AbortSignal.timeout(22000)]);
         const feedsReady={
           subway:preferences.modes.includes('subway')?feeds(subwayFeeds,6000):undefined,
           bus:preferences.modes.includes('bus')&&busKey&&preferences.bikeSource!=='ownBike'?feeds(['bus'],6000):undefined,
           bike:preferences.modes.includes('bike')&&preferences.maxBikingMinutes>0&&preferences.bikeSource==='citiBike'?feeds(['bikes'],6000):undefined
         };
         const started=performance.now();
         const adapter=createTransitousSearch(store,{fetcher,cache,contact,leaveNow:!input.departureTime&&!input.arrivalTime,runRequest:runProviderRequest,onRateLimit:pauseProvider,deadline,routingURL});
         const result=await route(input,store,{searcher:adapter.search,feedsReady,onPreview,onProgress,bikeCandidateLimit:1,rentalTransitFamilies:false,egressBikeConnections:true,lowAssistPickupLimit:2});
         if(adapter.metrics.failedRequests){
           result.partialSearch=true;
           result.warnings=[...new Set([...result.warnings,'One or more routing requests could not finish.'])];
           if(!result.searchIssues.length)result.searchIssues=['provider-unavailable'];
         }
         result.router=routerInfo;
         result.routingStats={elapsedMs:Math.round(performance.now()-started),providerRequests:adapter.metrics.requests,providerFailures:adapter.metrics.failedRequests,cacheHits:adapter.metrics.cacheHits,
           providerMs:Math.round(adapter.metrics.providerMilliseconds),longestProviderMs:Math.round(adapter.metrics.maxProviderMilliseconds),queueMs:Math.round(adapter.metrics.queueMilliseconds)};
         result.searchBounds={...result.searchBounds,windowMinutes:15,extraBikeConnections:2,bikeDockPairsPerAccess:1};
         result.notice=`Routes use ${dedicated?'the dedicated NYC router':'Transitous'} street and schedule data, checked against current MTA predictions and Citi Bike reports. Times are estimates and availability can change.`;
         return result;
       }finally{activePlans--;}
     };
     if(request.headers.get('accept')?.split(',').some(type=>type.trim()===planStreamType))return streamPlan(request,run);
     return json(await run(request.signal));
   }
   if(pathname==='/api/bike-stations'&&request.method==='GET'){
     await feeds(['bikes']);
     return json(bikeStationSnapshot(store));
   }
   if(['/api/bikes','/api/transit','/api/vehicles'].includes(pathname)&&request.method==='GET'){
     if(pathname==='/api/vehicles'){
       const query=vehicleQuery(url.searchParams);
       const lineFeed=query.lines.length===1&&Object.hasOwn(lineFeeds,query.lines[0])?lineFeeds[query.lines[0]]:null;
       await feeds([...(query.modes.includes('subway')?(lineFeed?[lineFeed]:subwayFeeds):[]),...(query.modes.includes('bus')?['bus','busVehicles']:[])],4500,query.board?15000:25000);
       return json(await vehicleResponse(store,query));
     }
     const coordinate={latitude:Number(url.searchParams.get('lat')),longitude:Number(url.searchParams.get('lon'))};
     if(!url.searchParams.has('lat')||!url.searchParams.has('lon')||!withinNYC(coordinate))return json({error:'Choose a start in New York City.'},400);
     if(pathname==='/api/bikes'){
       await feeds(['bikes']);
       if(!store.gbfs.get('station_status'))return json({error:'Current Citi Bike reports are unavailable.',status:store.status().bikes},503);
       const snapshot=bikeStationSnapshot(store);
       return json({...snapshot,stations:snapshot.stations.map(station=>({...station,metersAway:meters(coordinate,station.coordinate)})).filter(station=>station.metersAway<5000).sort((a,b)=>a.metersAway-b.metersAway).slice(0,20)});
     }
     if(url.searchParams.get('mode')==='subway'){
       await feeds(subwayFeeds);
       const board=nearbySubwayBoard(store,coordinate,{stop:url.searchParams.get('stop'),line:url.searchParams.get('line')});
       return json({...board,feedStatus:store.status(),generatedAt:new Date().toISOString(),radiusMeters:stationRadius});
     }
     if(url.searchParams.get('mode')==='bus'){
       const line=url.searchParams.get('line'),stop=url.searchParams.get('stop');
       const [,routeStops]=await Promise.all([feeds(['bus']),line&&busLineStops(store,line)]);
       const board=nearbyBusBoard(store,routeStops||lookup.busStops,coordinate,{stop,line,routeStops:Boolean(routeStops)});
       return json({...board,feedStatus:store.status(),generatedAt:new Date().toISOString(),radiusMeters:busStopRadius});
     }
     const stops=transitStops.map(stop=>({...stop,distance:meters(coordinate,{latitude:stop.lat,longitude:stop.lon})})).filter(stop=>stop.distance<=1200).sort((a,b)=>a.distance-b.distance);
     await feeds([...subwayFeeds,'bus']);
     return json({departures:store.departures(stops,Date.now(),{mode:url.searchParams.get('mode'),stop:url.searchParams.get('stop')}),feedStatus:store.status(),generatedAt:new Date().toISOString(),radiusMeters:1200});
   }
   return json({error:'Not found.'},404);
  }catch(error){const status=error.status||(/community routing limit/i.test(error.message)?429:502);return json({error:planError(error)},status);}
 };
}
