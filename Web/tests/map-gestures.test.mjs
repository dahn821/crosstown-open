import test from 'node:test';
import assert from 'node:assert/strict';
import {attachMapGestures} from '../dist/map-gestures.mjs';

const point=(x,y)=>({x,y,add(p){return point(x+p.x,y+p.y);},subtract(p){return point(x-p.x,y-p.y);},divideBy(n){return point(x/n,y/n);}});
function setup({zoom=13,dragging=true}={}){
  let time=1000,serial=0,control=false;
  const frames=new Map(),view=new EventTarget(),doc=new EventTarget(),container=new EventTarget();
  view.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial;};
  view.cancelAnimationFrame=id=>frames.delete(id);
  container.ownerDocument=doc;container.closest=()=>control?{}:null;doc.defaultView=view;
  const handler=initial=>{let enabled=initial;return {enabled:()=>enabled,enable(){enabled=true;},disable(){enabled=false;}};};
  const events=[],mapEvents=new Map();
  const map={options:{zoomDelta:1},center:point(100,200),zoom,
    dragging:handler(dragging),doubleClickZoom:handler(true),tapHold:handler(true),
    getContainer:()=>container,getMinZoom:()=>9,getMaxZoom:()=>19,getZoom(){return this.zoom;},
    getSize:()=>point(390,844),mouseEventToContainerPoint:t=>point(t.clientX,t.clientY),
    project:(p,z)=>point(p.x*2**z,p.y*2**z),unproject:(p,z)=>point(p.x/2**z,p.y/2**z),
    containerPointToLatLng(p){return this.unproject(this.project(this.center,this.zoom).add(p).subtract(this.getSize().divideBy(2)),this.zoom);},
    setView(center,z){this.center=center;this.zoom=z;},stop(){},
    setZoomAround(p,z){const anchor=this.containerPointToLatLng(p);this.center=this.unproject(this.project(anchor,z).add(this.getSize().divideBy(2)).subtract(p),z);this.zoom=z;},
    on(name,fn){mapEvents.set(name,fn);},off(name){mapEvents.delete(name);},fire(name){events.push(name);mapEvents.get(name)?.();}
  };
  const cleanup=attachMapGestures({map,now:()=>time});
  const finger=(x=150,y=330,id=1)=>({clientX:x,clientY:y,identifier:id});
  function send(type,touches=[],changedTouches=touches){
    const event=new Event(type,{cancelable:true});Object.assign(event,{touches,changedTouches});
    (type==='touchstart'||['click','dblclick'].includes(type)?container:doc).dispatchEvent(event);
    return event;
  }
  const begin=()=>{send('touchstart',[finger()]);time+=50;send('touchend',[],[finger()]);time+=90;send('touchstart',[finger()]);};
  const flush=()=>{for(const [id,fn] of frames){frames.delete(id);fn();}};
  return {map,view,container,send,finger,begin,flush,events,cleanup,advance:n=>time+=n,control:value=>control=value};
}

test('double-tap drag zooms down in and up out while keeping the tapped location fixed',()=>{
  const s=setup(),anchor=s.map.containerPointToLatLng(point(150,330));
  s.begin();assert.equal(s.map.dragging.enabled(),false);
  assert.equal(s.send('touchmove',[s.finger(150,458)]).defaultPrevented,true);s.flush();
  assert.equal(s.map.zoom,14);
  for(let y=450;y>=202;y-=8){s.send('touchmove',[s.finger(150,y)]);s.flush();}
  assert.equal(s.map.zoom,12);
  const after=s.map.containerPointToLatLng(point(150,330));
  assert(Math.abs(after.x-anchor.x)<1e-10&&Math.abs(after.y-anchor.y)<1e-10);
  s.send('touchend',[],[s.finger(150,202)]);
  assert(s.map.dragging.enabled()&&s.map.doubleClickZoom.enabled()&&s.map.tapHold.enabled());
  assert.deepEqual(s.events,['quickzoomstart','quickzoomend']);s.cleanup();
});

test('an ordinary double tap zooms once and suppresses a duplicate browser double click',()=>{
  const s=setup();s.begin();s.advance(50);s.send('touchend',[],[s.finger()]);
  assert.equal(s.map.zoom,14);
  assert.equal(s.send('dblclick').defaultPrevented,true);
  s.advance(450);assert.equal(s.send('dblclick').defaultPrevented,false);
  s.cleanup();
});

test('a focused page control blurring between taps does not cancel the gesture',()=>{
  const s=setup();s.send('touchstart',[s.finger()]);s.advance(40);s.send('touchend',[],[s.finger()]);
  const blur=new Event('blur');Object.defineProperty(blur,'target',{value:{tagName:'BUTTON'}});
  s.view.dispatchEvent(blur);s.advance(80);s.send('touchstart',[s.finger()]);
  assert.equal(s.map.dragging.enabled(),false);
  s.send('touchmove',[s.finger(150,458)]);s.flush();assert.equal(s.map.zoom,14);s.cleanup();
});

test('normal pans, slow or distant taps, and map controls remain outside quick zoom',()=>{
  for(const variant of ['pan','slow','distant','control']){
    const s=setup();
    s.send('touchstart',[s.finger()]);
    if(variant==='pan')assert.equal(s.send('touchmove',[s.finger(190,330)]).defaultPrevented,false);
    s.advance(50);s.send('touchend',[],[s.finger(variant==='pan'?190:150,330)]);
    s.advance(variant==='slow'?400:80);s.control(variant==='control');
    const p=s.finger(variant==='distant'?250:150,330);
    assert.equal(s.send('touchstart',[p]).defaultPrevented,false);
    assert(s.map.dragging.enabled());
    s.send('touchmove',[s.finger(p.clientX,470)]);s.flush();s.send('touchend',[],[p]);
    assert.equal(s.map.zoom,13);s.cleanup();
  }
});

test('a second finger hands the gesture back to pinch zoom and cancellation never adds a zoom step',()=>{
  const s=setup();s.begin();
  const pinch=s.send('touchstart',[s.finger(),s.finger(240,420,2)]);
  assert.equal(pinch.defaultPrevented,false);assert(s.map.dragging.enabled());
  s.send('touchend',[],[s.finger(),s.finger(240,420,2)]);assert.equal(s.map.zoom,13);
  s.begin();s.send('touchcancel',[],[s.finger()]);assert.equal(s.map.zoom,13);
  assert(s.map.dragging.enabled()&&s.map.doubleClickZoom.enabled());s.cleanup();
});

test('zoom limits, background interruption, disabled handlers and cleanup are preserved',()=>{
  const s=setup({zoom:18.5,dragging:false});s.begin();
  s.send('touchmove',[s.finger(150,2300)]);s.flush();assert.equal(s.map.zoom,19);
  s.send('touchmove',[s.finger(150,-2300)]);s.flush();assert.equal(s.map.zoom,9);
  s.view.dispatchEvent(new Event('blur'));
  assert.equal(s.map.dragging.enabled(),false);assert(s.map.doubleClickZoom.enabled());
  s.begin();s.cleanup();
  assert.equal(s.map.dragging.enabled(),false);assert(s.map.doubleClickZoom.enabled());
  s.send('touchmove',[s.finger(150,700)]);s.flush();assert.equal(s.map.zoom,9);
});
