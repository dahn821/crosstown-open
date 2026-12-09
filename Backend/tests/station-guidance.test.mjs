import test from 'node:test';
import assert from 'node:assert/strict';
import {FeedStore} from '../feeds.mjs';
import {addStationGuidance,stationEntranceIndex} from '../station-guidance.mjs';

test('exit guidance uses an official MTA exit and distinguishes train direction',()=>{
 const station={name:'96 St',latitude:40.785672,longitude:-73.95107};
 const store=new FeedStore({tripIndex:{stops:{625:station,'625N':{...station,parent:'625'}},routes:{}},
  stationStructures:[{gtfs_stop_id:'625',complex_id:'396',north_direction_label:'Uptown'}]});
 const leg={mode:'subway',line:'6',boardStopId:'626N',alightStopId:'625N',from:{name:'86 St',coordinate:{latitude:40.7795,longitude:-73.9556}},
  to:{name:'96 St',coordinate:station},coordinates:[{latitude:40.785,longitude:-73.9515},station]};
 const route={legs:[leg,{mode:'walk',to:{coordinate:{latitude:40.787,longitude:-73.95}}}]};
 addStationGuidance(route,store);
 const guidance=leg.stationGuidance;
 assert(guidance.exit?.source.includes('data.ny.gov'));
 assert.equal(guidance.carPosition.section,'front');
 assert(guidance.carPosition.instruction.includes('(estimate)'));
 assert(guidance.note.includes('Platform connections'));
 const arrivingSouth={...leg,coordinates:[{latitude:40.787,longitude:-73.9503},station]};
 addStationGuidance({legs:[arrivingSouth,route.legs[1]]},store);
 assert.equal(arrivingSouth.stationGuidance.carPosition.section,'rear');
});

test('hosted guidance uses its explicitly loaded entrance catalog',()=>{
 const entrance={id:'public-mta-stairs',stopIds:['625'],type:'Stair',exit:true,entry:true,coordinate:{latitude:40.7859,longitude:-73.9508}};
 const store={stationEntrances:stationEntranceIndex({source:'https://data.ny.gov/resource/i9wp-a4ja.json',entrances:[entrance]})};
 const leg={mode:'subway',line:'6',boardStopId:'626N',alightStopId:'625N',from:{name:'86 St',coordinate:{latitude:40.7795,longitude:-73.9556}},to:{name:'96 St',coordinate:{latitude:40.785672,longitude:-73.95107}},coordinates:[]};
 addStationGuidance({legs:[leg]},store);
 assert.equal(leg.stationGuidance.entry,null);
 assert.equal(leg.stationGuidance.exit.id,entrance.id);
 assert.equal(leg.stationGuidance.exit.source,'https://data.ny.gov/resource/i9wp-a4ja.json');
});
