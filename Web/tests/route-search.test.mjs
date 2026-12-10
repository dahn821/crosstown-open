import test from 'node:test';
import assert from 'node:assert/strict';
import {searchRoutes,createRouteSelection} from '../dist/route-search.mjs';

test('automatic selection follows the best-ranked route when later comparisons beat the first result',()=>{
  const selection=createRouteSelection(),first={id:'first-bus',minutes:25},better={id:'faster-subway',minutes:15};
  assert.equal(selection.index([first]),0);
  assert.equal([better,first][selection.index([better,first])].id,'faster-subway');
  const final={id:'final-best',minutes:13};
  assert.equal([final,better,first][selection.index([final,better,first])].id,'final-best');
});

test('only an explicit route choice stays pinned during reranking, and a new search resets it',()=>{
  const selection=createRouteSelection(),chosen={id:'chosen-bus'},best={id:'best-subway'};
  selection.choose(chosen);
  assert.equal(selection.index([best,chosen]),1);
  assert.equal(selection.index([best]),0);
  assert.equal(selection.index([chosen,best]),0);
  selection.reset();assert.equal(selection.index([best,chosen]),0);
});

test('selection respects the server preference ranking instead of sorting by travel time again',()=>{
  const selection=createRouteSelection(),sheltered={id:'less-outside',minutes:20},fastest={id:'more-outside',minutes:15};
  assert.equal([sheltered,fastest][selection.index([sheltered,fastest])].id,'less-outside');
  assert.equal(selection.index([]),0);
});

test('split stream chunks show the first route before the final comparison arrives',async t=>{
  const encoder=new TextEncoder(),seen=Promise.withResolvers();
  let stream;
  const body=new ReadableStream({start(controller){stream=controller;}});
  t.mock.method(globalThis,'fetch',async(_url,options)=>{
    assert.match(options.headers.Accept,/application\/x-ndjson/);
    return new Response(body,{headers:{'Content-Type':'application/x-ndjson'}});
  });
  const route={minutes:3,legs:[{mode:'walk'}]},plan={routes:[route]};
  const pending=searchRoutes({},{onPreview:seen.resolve});
  const preview=JSON.stringify({type:'preview',route})+'\n';
  stream.enqueue(encoder.encode(preview.slice(0,13)));
  stream.enqueue(encoder.encode(preview.slice(13)));
  assert.deepEqual(await seen.promise,route);
  stream.enqueue(encoder.encode(JSON.stringify({type:'result',plan})+'\n'));
  stream.close();
  assert.deepEqual(await pending,plan);
});

test('route search still accepts a regular JSON plan from a local server',async t=>{
  const plan={routes:[]};
  t.mock.method(globalThis,'fetch',async()=>Response.json(plan));
  assert.deepEqual(await searchRoutes({},{onPreview:()=>assert.fail('Unexpected preview')}),plan);
});

test('mode comparisons reach the UI before the full search completes',async t=>{
  const encoder=new TextEncoder(),seen=Promise.withResolvers();
  let stream;
  const body=new ReadableStream({start(controller){stream=controller;}});
  t.mock.method(globalThis,'fetch',async(_url,options)=>{
    assert.match(options.headers.Accept,/application\/x-ndjson/);
    return new Response(body,{headers:{'Content-Type':'application/x-ndjson'}});
  });
  const first={routes:[{id:'walk'}],searchComplete:false},final={routes:[{id:'subway'},{id:'walk'}]};
  const pending=searchRoutes({},{onProgress:seen.resolve});
  stream.enqueue(encoder.encode(JSON.stringify({type:'routes',plan:first})+'\n'));
  assert.deepEqual(await seen.promise,first);
  stream.enqueue(encoder.encode(JSON.stringify({type:'result',plan:final})+'\n'));
  stream.close();
  assert.deepEqual(await pending,final);
});
