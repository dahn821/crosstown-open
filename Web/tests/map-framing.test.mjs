import test from 'node:test';
import assert from 'node:assert/strict';
import {mapFramePadding} from '../dist/map-framing.mjs';

test('phone routes fit between the actual top controls and bottom sheet with room for pins',()=>{
  assert.deepEqual(mapFramePadding({width:390,height:844,top:184,bottom:364,right:34}),{paddingTopLeft:[24,208],paddingBottomRight:[58,388]});
  assert.deepEqual(mapFramePadding({width:390,height:844,top:58,bottom:413,right:34}),{paddingTopLeft:[24,82],paddingBottomRight:[58,437]});
});
test('desktop framing leaves room beside the place or route panel, and small viewports retain a map center',()=>{
  const desktop=mapFramePadding({width:1280,height:800,left:406,top:58,bottom:48,right:40});
  assert.deepEqual(desktop,{paddingTopLeft:[430,82],paddingBottomRight:[64,72]});
  const small=mapFramePadding({width:320,height:450,top:180,bottom:350,left:0,right:34});
  assert(small.paddingTopLeft[1]+small.paddingBottomRight[1]<=355);
  assert(small.paddingTopLeft[0]+small.paddingBottomRight[0]<=224);
});
