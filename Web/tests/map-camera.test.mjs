import test from 'node:test';
import assert from 'node:assert/strict';
import {rotateScreenOffset} from '../dist/map-camera.mjs';
const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);
test('screen offsets follow the camera bearing for map anchors and navigation',()=>{
 const east=rotateScreenOffset({x:100,y:0},90);close(east.x,0);close(east.y,100);
 const north=rotateScreenOffset({x:0,y:-60},90);close(north.x,60);close(north.y,0);
 const south=rotateScreenOffset({x:100,y:0},180);close(south.x,-100);close(south.y,0);
});
test('rotating and undoing a screen offset preserves its position and length',()=>{
 for(const bearing of [-180,-45,0,35,90,179]){
  const original={x:-84,y:205},rotated=rotateScreenOffset(original,bearing),restored=rotateScreenOffset(rotated,-bearing);
  close(restored.x,original.x);close(restored.y,original.y);
  close(Math.hypot(rotated.x,rotated.y),Math.hypot(original.x,original.y));
 }
});
