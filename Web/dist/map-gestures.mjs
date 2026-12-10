// One-finger zoom: tap, then hold the second tap and slide vertically.
// Touch capture runs before Leaflet's pan and double-click handlers.
export function attachMapGestures({map,now=()=>performance.now()}){
  const container=map.getContainer(),doc=container.ownerDocument,view=doc.defaultView;
  const tapDuration=280,tapGap=320,tapDistance=28,slop=8,pixelsPerLevel=120;
  const options={capture:true,passive:false},listeners=[];
  let finger,firstTap,gesture,frame,ignoreMouseUntil=0,removed=false;
  const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  const touch=(event,id)=>Array.from(event.touches||[]).find(point=>point.identifier===id);
  const clamp=zoom=>Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),zoom));
  const stop=event=>{if(event.cancelable)event.preventDefault();event.stopImmediatePropagation();};
  function listen(target,type,listener){target.addEventListener(type,listener,options);listeners.push([target,type,listener]);}
  function render(){
    frame=undefined;
    if(!gesture?.moved)return;
    const offset=map.getSize().divideBy(2).subtract(gesture.point);
    const center=map.unproject(map.project(gesture.anchor,gesture.zoom).add(map.screenOffsetToWorld?.(offset)||offset),gesture.zoom);
    map.setView(center,gesture.zoom,{animate:false});
  }
  function finish({cancel=false,restore=true}={}){
    if(!gesture)return;
    if(frame!==undefined)view.cancelAnimationFrame(frame);
    frame=undefined;
    const current=gesture;
    if(!cancel){
      if(current.moved)render();
      else if(now()-current.startedAt<=tapDuration)map.setZoomAround(current.point,clamp(current.startZoom+(map.options.zoomDelta||1)),{animate:false});
    }
    gesture=undefined;
    ignoreMouseUntil=now()+400;
    if(restore)for(const handler of current.handlers)handler.enable();
    if(current.moved)map.fire('quickzoomend');
  }
  function reset(){finish({cancel:true});finger=firstTap=undefined;}
  function start(event){
    if(event.touches.length!==1){reset();return;}
    if(event.target.closest?.('button,a,input,select,textarea,[role="button"],.leaflet-control,.leaflet-popup')){
      firstTap=undefined;return;
    }
    ignoreMouseUntil=0;
    const point=event.touches[0],time=now();
    finger={identifier:point.identifier,clientX:point.clientX,clientY:point.clientY,startedAt:time,moved:false};
    if(!firstTap||time-firstTap.endedAt>tapGap||distance(point,firstTap)>tapDistance){firstTap=undefined;return;}
    firstTap=undefined;
    map.stop();
    const anchorPoint=map.mouseEventToContainerPoint(point),handlers=[];
    for(const name of ['dragging','doubleClickZoom','tapHold']){
      const handler=map[name];
      if(handler?.enabled()){handlers.push(handler);handler.disable();}
    }
    gesture={...finger,point:anchorPoint,anchor:map.containerPointToLatLng(anchorPoint),
      startZoom:map.getZoom(),zoom:map.getZoom(),handlers,moved:false};
    stop(event);
  }
  function move(event){
    if(!finger)return;
    const point=touch(event,finger.identifier);
    if(!point||event.touches.length!==1){reset();return;}
    if(distance(point,finger)>slop)finger.moved=true;
    if(!gesture)return;
    stop(event);
    if(!gesture.moved&&finger.moved){
      gesture.moved=true;
      map.fire('quickzoomstart');
    }
    if(!gesture.moved)return;
    const delta=point.clientY-gesture.clientY;
    gesture.zoom=clamp(gesture.startZoom+Math.sign(delta)*Math.max(0,Math.abs(delta)-slop)/pixelsPerLevel);
    if(frame===undefined)frame=view.requestAnimationFrame(render);
  }
  function end(event){
    if(gesture){
      if(touch(event,gesture.identifier))return;
      stop(event);finish();finger=firstTap=undefined;return;
    }
    if(!finger)return;
    const point=Array.from(event.changedTouches||[]).find(item=>item.identifier===finger.identifier);
    if(!point)return;
    firstTap=!event.touches.length&&!finger.moved&&distance(point,finger)<=slop&&now()-finger.startedAt<=tapDuration?
      {clientX:point.clientX,clientY:point.clientY,endedAt:now()}:undefined;
    finger=undefined;
  }
  function mouse(event){if(now()<ignoreMouseUntil)stop(event);}
  // Capture also sees blur events from controls within the page. Only a
  // real window focus loss should interrupt the two-tap sequence.
  function blur(event){if(event.target===view)reset();}
  function visibility(){if(doc.hidden)reset();}
  listen(container,'touchstart',start);
  listen(doc,'touchmove',move);
  listen(doc,'touchend',end);
  listen(doc,'touchcancel',reset);
  for(const type of ['mousedown','mouseup','click','dblclick','contextmenu'])listen(container,type,mouse);
  listen(view,'blur',blur);listen(view,'resize',reset);listen(doc,'visibilitychange',visibility);
  function cleanup(restore=true){
    if(removed)return;removed=true;
    finish({cancel:true,restore});finger=firstTap=undefined;
    for(const [target,type,listener] of listeners)target.removeEventListener(type,listener,options);
    map.off('unload',unload);
  }
  function unload(){cleanup(false);}
  map.on('unload',unload);
  return ()=>cleanup();
}
