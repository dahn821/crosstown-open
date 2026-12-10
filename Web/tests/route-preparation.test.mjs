import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoutePreparation} from '../dist/route-preparation.mjs';
const request={origin:{id:'penn',coordinate:{latitude:40.7505,longitude:-73.9934}},destination:{id:'chada'},preferences:{priority:'fastest'}};
const tick=()=>new Promise(resolve=>queueMicrotask(resolve));

test('Directions adopts a pending place search and receives both existing and later ranked results',async()=>{
  let calls=0,options,finish;
  const preparation=createRoutePreparation({searcher:async(_,input)=>{calls++;options=input;return new Promise(resolve=>finish=resolve);}});
  preparation.prepare(request);await tick();
  const first={routes:[{id:'walk'}]},later={routes:[{id:'subway'},{id:'walk'}]};
  options.onProgress(first);
  const seen=[],directions=preparation.search(request,{onProgress:plan=>seen.push(plan)});
  options.onProgress(later);finish(later);
  assert.equal(await directions,later);assert.equal(calls,1);assert.deepEqual(seen,[first,later]);
});

test('a completed place search opens immediately and a later manual refresh makes a new request',async()=>{
  let calls=0;const result={routes:[{id:'best'}]},states=[];
  const preparation=createRoutePreparation({searcher:async()=>{calls++;return result;}});
  preparation.prepare(request,state=>states.push(state.status));await tick();await tick();await tick();
  assert.equal(await preparation.search(request),result);assert.equal(calls,1);assert(states.includes('ready'));
  await preparation.search(request);assert.equal(calls,2);
});

test('changing the selected place cancels old work and ignores its late status updates',async()=>{
  const jobs=[],states=[];
  const preparation=createRoutePreparation({searcher:(_,options)=>new Promise(resolve=>jobs.push({...options,resolve}))});
  preparation.prepare(request,state=>states.push('old:'+state.status));await tick();
  preparation.prepare({...request,destination:{id:'other'}},state=>states.push('new:'+state.status));await tick();
  assert(jobs[0].signal.aborted);jobs[0].resolve({routes:[]});await tick();await tick();
  assert(!states.includes('old:ready'));
  preparation.cancel();assert(jobs[1].signal.aborted);jobs[1].resolve({routes:[]});
});

test('expired departures, changed origin, changed time and changed preferences cannot reuse preparation',async()=>{
  for(const changed of ['age','origin','time','preferences']){
    let calls=0,now=1000;
    const preparation=createRoutePreparation({now:()=>now,searcher:async()=>{calls++;return {routes:[]};}});
    preparation.prepare(request);await tick();await tick();
    let next=request;
    if(changed==='age')now+=20001;
    if(changed==='origin')next={...request,origin:{...request.origin,coordinate:{latitude:40.76,longitude:-73.99}}};
    if(changed==='time')next={...request,departureTime:'2026-12-10T23:00:00Z'};
    if(changed==='preferences')next={...request,preferences:{priority:'sheltered'}};
    await preparation.search(next);assert.equal(calls,2,changed);
  }
});

test('a failed preparation retries on Directions, and canceling the adopted search aborts its fetch',async()=>{
  let calls=0;
  const preparation=createRoutePreparation({searcher:async()=>{if(++calls===1)throw Error('Unavailable');return {routes:[]};}});
  preparation.prepare(request);await tick();await tick();await tick();
  await preparation.search(request);assert.equal(calls,2);
  let signal,finish;
  const pending=createRoutePreparation({searcher:(_,options)=>{signal=options.signal;return new Promise(resolve=>finish=resolve);}});
  pending.prepare(request);await tick();
  const controller=new AbortController(),opened=pending.search(request,{signal:controller.signal});
  controller.abort();assert(signal.aborted);finish({routes:[]});
  await assert.rejects(opened,error=>error.name==='AbortError');
});
