import test from 'node:test';
import assert from 'node:assert/strict';
import {busCorridor,busCorridorQuery,createBusCorridorCatalog} from '../bus-corridors.mjs';

const store=()=>({departures:()=>[],status:()=>({bus:{configured:true,stale:false}})});
test('Madison Avenue groups the real M1, M2, M3 and M4 patterns with their own boarding stops',()=>{
 const result=busCorridor(store(),{line:'M1',fromStop:'403456',toStop:'404191'});
 assert.deepEqual(result.lines.map(item=>item.line),['M1','M2','M3','M4']);
 const m3=result.lines.find(item=>item.line==='M3');
 assert.equal(m3.sameBoardingStop,false);
 assert.match(m3.boardingStop.name,/37 St/);
 assert(result.network.segments[0].points.length>20);
 assert(!result.lines.some(item=>item.line.startsWith('BxM')),'Pickup-only express service is not a Manhattan-only alternative.');
});

test('opposite direction and pickup-only service cannot become shared-route alternatives',()=>{
 const stops={a:{name:'A',latitude:40.75,longitude:-73.98},b:{name:'B',latitude:40.755,longitude:-73.98},c:{name:'C',latitude:40.76,longitude:-73.98}};
 const forward={directionId:0,headsign:'Uptown',stops:['a','b','c'],points:[[40.75,-73.98],[40.755,-73.98],[40.76,-73.98]]};
 const s=store();s.busCorridors=createBusCorridorCatalog({stops,routes:{A:{patterns:[forward]},B:{patterns:[{...forward,stops:['c','b','a'],points:forward.points.slice().reverse()}]},C:{patterns:[{...forward,dropOffStops:[]}]}}});
 assert.deepEqual(busCorridor(s,{line:'A',fromStop:'a',toStop:'c'}).lines.map(item=>item.line),['A']);
});

test('a limited bus countdown belongs to its actual boarding stop and must reach the alighting stop',()=>{
 const s=store();
 s.departures=(_stops,_now,{line})=>line==='M2'?[{id:'live-limited',line,tripId:'actual-trip',stop:{id:'400018'},departureTime:new Date(Date.now()+60000).toISOString()}]:[];
 s.connection=query=>query.toStop==='404191'&&query.tripId==='actual-trip'?{}:null;
 const result=busCorridor(s,{line:'M1',fromStop:'403456',toStop:'404191'}),m2=result.lines.find(item=>item.line==='M2');
 assert.equal(m2.boardingStop.id,'400018');assert.equal(m2.sameBoardingStop,false);assert.equal(m2.departures.length,1);
 s.connection=()=>null;
 assert.equal(busCorridor(s,{line:'M1',fromStop:'403456',toStop:'404191'}).departures.length,0);
});

test('corridor requests validate the route, stops and map location',()=>{
 assert.equal(busCorridorQuery(new URLSearchParams({line:'M1',fromStop:'MTA_403456'})).fromStop,'403456');
 for(const query of [{line:'../../secrets'},{line:'M1',lat:'0',lon:'0'},{line:'M1',fromStop:'<script>'}])assert.throws(()=>busCorridorQuery(new URLSearchParams(query)));
});
