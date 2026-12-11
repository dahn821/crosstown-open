import test from 'node:test';
import assert from 'node:assert/strict';
import {attachSheetGestures} from '../dist/sheet-gestures.mjs';

function setup({snap='half',mobile=true}={}){
 let time=1000,serial=0,capture=false;
 const points={peek:128,half:320,full:700},styles=new Map(),frames=new Map(),doc=new EventTarget(),view=new EventTarget(),card=new EventTarget();
 doc.defaultView=view;view.getComputedStyle=node=>({overflowY:node.overflowY||'visible'});view.matchMedia=()=>({matches:false});
 view.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial;};view.cancelAnimationFrame=id=>frames.delete(id);
 card.ownerDocument=doc;card.dataset={};card.style={setProperty:(key,value)=>styles.set(key,value)};
 card.getBoundingClientRect=()=>({height:Number.parseFloat(styles.get('--drag-height'))||points[snap]});
 card.contains=node=>{for(;node;node=node.parentElement)if(node===card)return true;return false;};
 card.setPointerCapture=()=>capture=true;card.hasPointerCapture=()=>capture;card.releasePointerCapture=()=>capture=false;
 const scroller={parentElement:card,overflowY:'auto',scrollHeight:1500,scrollTop:0,get clientHeight(){return card.getBoundingClientRect().height-140;}};
 const button={parentElement:scroller,closest:()=>null},header={parentElement:card,closest:()=>null},input={parentElement:scroller,closest:()=>({})};
 const setSnap=value=>{snap=value;styles.delete('--drag-height');delete card.dataset.dragging;};
 const helper=attachSheetGestures({card,isMobile:()=>mobile,getPoints:()=>points,getSnap:()=>snap,setSnap,now:()=>time});
 function send(type,{x=100,y=500,target=button,detail=1,pointerId=1,isPrimary=true}={}){
  const event=new Event(type,{cancelable:true});Object.assign(event,{clientX:x,clientY:y,button:0,pointerId,isPrimary,detail});Object.defineProperty(event,'target',{value:target});
  (['pointerdown','click','contextmenu'].includes(type)?card:doc).dispatchEvent(event);return event;
 }
 const move=(y,extra={})=>{time+=60;return send('pointermove',{y,...extra});};
 const finish=y=>{time+=150;return send('pointerup',{y});};
 const frame=()=>{time+=16;const pending=[...frames];frames.clear();for(const [,fn] of pending)fn();};
 return {card,doc,view,scroller,button,header,input,send,move,finish,frame,frames,styles,helper,advance:n=>time+=n,height:()=>card.getBoundingClientRect().height,snap:()=>snap};
}

test('a vertical swipe can begin on a content button and snaps the sheet without activating that button',()=>{
 const s=setup();s.send('pointerdown');assert(s.move(250).defaultPrevented);assert.equal(s.height(),570);
 s.finish(250);assert.equal(s.snap(),'full');assert(s.send('click').defaultPrevented);
 assert(!s.send('click',{detail:0}).defaultPrevented,'Keyboard activation must remain available');
 s.helper.cleanup();
});

test('expanded content scrolls to the top before the same downward gesture collapses the sheet',()=>{
 const s=setup({snap:'full'});s.scroller.scrollTop=220;s.send('pointerdown',{y:300});
 s.move(550);assert.equal(s.scroller.scrollTop,0);assert.equal(s.height(),670);
 s.move(800);assert.equal(s.height(),420);
 s.move(500);assert.equal(s.height(),700);assert.equal(s.scroller.scrollTop,20);
 s.finish(500);assert.equal(s.snap(),'full');s.helper.cleanup();
});

test('upward dragging expands first and then scrolls content after reaching full height',()=>{
 const s=setup();s.send('pointerdown',{y:700});s.move(200);
 assert.equal(s.height(),700);assert.equal(s.scroller.scrollTop,120);
 s.finish(200);assert.equal(s.snap(),'full');s.helper.cleanup();
});

test('ordinary taps, horizontal swipes, form inputs and desktop interaction are left intact',()=>{
 const s=setup();s.send('pointerdown');s.send('pointerup');assert(!s.send('click').defaultPrevented);
 s.send('pointerdown');assert(!s.move(490,{x:240}).defaultPrevented);assert.equal(s.height(),320);s.finish(490);
 s.send('pointerdown',{target:s.input});assert(!s.move(200).defaultPrevented);s.finish(200);
 s.helper.cleanup();
 const desktop=setup({mobile:false});desktop.send('pointerdown');assert(!desktop.move(200).defaultPrevented);assert.equal(desktop.height(),320);desktop.helper.cleanup();
});

test('content has bounded release momentum and a new touch stops it immediately',()=>{
 const s=setup({snap:'full'});s.send('pointerdown');s.move(380);const atRelease=s.scroller.scrollTop;
 s.send('pointerup',{y:380});assert(s.frames.size);s.frame();assert(s.scroller.scrollTop>atRelease);assert.equal(s.snap(),'full');
 s.send('pointerdown');assert.equal(s.frames.size,0);
 s.finish(380);s.helper.cleanup();
});

test('ordinary text selection cannot steal a sheet drag, while a held text selection stays usable',()=>{
 const s=setup();let cleared=false;s.doc.getSelection=()=>({isCollapsed:false,removeAllRanges(){cleared=true;}});
 s.send('pointerdown');assert(s.move(250).defaultPrevented);assert.equal(s.height(),570);assert(cleared);s.finish(250);s.helper.cleanup();
 const held=setup();held.doc.getSelection=()=>({isCollapsed:false});held.send('pointerdown');held.advance(500);
 assert(!held.move(250).defaultPrevented);assert.equal(held.height(),320);held.helper.cleanup();
});

test('cancellation, a second finger, blur and cleanup restore the sheet instead of leaving it mid-drag',()=>{
 for(const interruption of ['cancel','second','blur','cleanup']){
  const s=setup();s.send('pointerdown');s.move(300);assert(s.styles.has('--drag-height'));
  if(interruption==='cancel')s.send('pointercancel');
  if(interruption==='second')s.send('pointerdown',{pointerId:2,isPrimary:false});
  if(interruption==='blur')s.view.dispatchEvent(new Event('blur'));
  if(interruption==='cleanup')s.helper.cleanup();
  assert.equal(s.height(),320,interruption);assert.equal(s.card.dataset.dragging,undefined,interruption);
  s.helper.cleanup();
 }
});
