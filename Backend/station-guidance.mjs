import fs from 'node:fs';
import {stationStopID,subwayDirection} from './subway-stations.mjs';

let catalog={entrances:[]};
try{catalog=JSON.parse(fs.readFileSync(new URL('./data/station-entrances.json',import.meta.url),'utf8'));}catch{}
export function stationEntranceIndex(data=catalog){
  const byStop=new Map();
  for(const entrance of data.entrances){
    for(const stop of entrance.stopIds){
      if(!byStop.has(stop))byStop.set(stop,[]);
      byStop.get(stop).push(entrance);
    }
  }
  return {byStop,source:data.source};
}
const defaultEntrances=stationEntranceIndex();
const meters=(a,b)=>Math.hypot((a.latitude-b.latitude)*111200,(a.longitude-b.longitude)*84200);
const side=(from,to)=>{
  const north=(to.latitude-from.latitude)*111200,east=(to.longitude-from.longitude)*84200;
  const vertical=Math.abs(north)>12?(north>0?'north':'south'):'';
  const horizontal=Math.abs(east)>12?(east>0?'east':'west'):'';
  return vertical+horizontal;
};
const title=value=>value[0].toUpperCase()+value.slice(1);
const entranceType=type=>type==='Stair'?'stairs':type==='Elevator'?'elevator':type.toLowerCase();
const namedStreet=step=>step?.streetName&&!/^(path|footway|walkway|sidewalk|steps|stairs|street)$/i.test(step.streetName)?step.streetName:null;

function chooseEntrance(stopId,near,purpose,station,street,catalog){
  const entrances=(catalog.byStop.get(stationStopID(stopId))||[]).filter(entrance=>entrance[purpose]);
  const best=entrances.reduce((best,next)=>!best||meters(next.coordinate,near)<meters(best.coordinate,near)?next:best,null);
  if(!best)return null;
  const compass=side(station,best.coordinate),type=entranceType(best.type);
  const description=[compass&&title(compass)+' side',type,street].filter(Boolean).join(' · ');
  return {id:best.id,name:description,coordinate:best.coordinate,type:best.type,source:catalog.source};
}

function carSection(leg,exit,store){
  const station=store.subwayCatalog?.complexes.get(store.subwayCatalog.resolve(leg.alightStopId));
  if(!exit||!station)return null;
  const platforms=new Set(station.platforms.map(platform=>stationStopID(platform.gtfsId)));
  if(platforms.size!==1)return null;
  const end=leg.coordinates.at(-1);
  const before=leg.coordinates.slice(0,-1).reverse().find(point=>meters(end,point)>=70);
  if(!before||meters(end,exit.coordinate)>180)return null;
  const north=(end.latitude-before.latitude)*111200,east=(end.longitude-before.longitude)*84200;
  const length=Math.hypot(north,east);
  const dy=(exit.coordinate.latitude-end.latitude)*111200,dx=(exit.coordinate.longitude-end.longitude)*84200;
  const along=(north*dy+east*dx)/length,lateral=Math.abs(east*dy-north*dx)/length;
  if(lateral>65)return null;
  const section=along>30?'front':along< -30?'rear':'middle';
  return {section,instruction:'Board toward the '+section+' of the train (estimate).',
    detail:'Based on the mapped street exit at '+leg.to.name+'. Follow station signs for the stairs.'};
}

export function addStationGuidance(route,store){
  const entrances=store.stationEntrances??defaultEntrances;
  for(const [index,leg] of route.legs.entries()){
    if(leg.mode!=='subway')continue;
    const metadata=store.subwayCatalog?.metadata.get(stationStopID(leg.boardStopId));
    const direction=subwayDirection(leg.boardStopId,metadata);
    const previous=route.legs[index-1],after=route.legs[index+1];
    const onward=route.legs.slice(index+1).find(next=>next.mode!=='walk');
    const destinationComplex=store.subwayCatalog?.resolve(leg.alightStopId);
    const transfersToTrain=onward?.mode==='subway'&&destinationComplex&&destinationComplex===store.subwayCatalog?.resolve(onward.boardStopId);
    const transfer=transfersToTrain?
      'Stay inside the station and follow signs for '+subwayDirection(onward.boardStopId,
        store.subwayCatalog.metadata.get(stationStopID(onward.boardStopId)))+' '+onward.line+
        (onward.headsign?' toward '+onward.headsign:'. Get off at '+onward.to.name)+'.':null;
    const boarding=direction+' '+leg.line+(leg.headsign?' toward '+leg.headsign:'. Get off at '+leg.to.name);
    const streetAtStart=previous?.mode==='walk'?namedStreet(previous.steps?.at(-1)):null;
    const streetAtEnd=after?.mode==='walk'?namedStreet(after.steps?.find(step=>step.distance>5)):null;
    const entry=index===route.legs.findIndex(next=>next.mode==='subway')?
      chooseEntrance(leg.boardStopId,previous?.from.coordinate??leg.from.coordinate,'entry',leg.from.coordinate,streetAtStart,entrances):null;
    const exit=!transfersToTrain?
      chooseEntrance(leg.alightStopId,after?.to.coordinate??leg.to.coordinate,'exit',leg.to.coordinate,streetAtEnd,entrances):null;
    leg.stationGuidance={boarding,entry,exit,transfer,carPosition:carSection(leg,exit,store),
      note:'Street entrance locations are from MTA. Platform connections and temporary closures require station signs.'};
  }
  return route;
}
