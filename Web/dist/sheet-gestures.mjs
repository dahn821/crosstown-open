// A single vertical gesture can resize the sheet and then scroll its contents.
// Horizontal swipes and ordinary taps remain available to the native controls.
export function attachSheetGestures({card,isMobile,getPoints,getSnap,setSnap,now=()=>performance.now()}){
  const doc=card.ownerDocument,view=doc.defaultView,listeners=[];
  const options={capture:true,passive:false};
  let drag,momentum,ignoreClickUntil=0;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const prevent=event=>{if(event.cancelable)event.preventDefault();event.stopPropagation();};
  function listen(target,type,handler){target.addEventListener(type,handler,options);listeners.push([target,type,handler]);}
  function stopMomentum(){if(momentum!=null)view.cancelAnimationFrame(momentum);momentum=undefined;}
  function scrollContainer(target){
    for(let node=target;node&&card.contains(node);node=node.parentElement){
      if(/auto|scroll/.test(view.getComputedStyle(node).overflowY)&&node.scrollHeight>node.clientHeight+1)return node;
      if(node===card)break;
    }
  }
  function release(current){
    if(card.hasPointerCapture?.(current.id))card.releasePointerCapture(current.id);
  }
  function cancel(){
    stopMomentum();
    const current=drag;drag=undefined;
    if(!current)return;
    if(current.moved){ignoreClickUntil=now()+450;setSnap(getSnap());}
    release(current);
  }
  function start(event){
    if(event.isPrimary===false){cancel();return;}
    if(!isMobile()||event.button!==0)return;
    cancel();ignoreClickUntil=0;
    if(event.target.closest?.('input,select,textarea,[contenteditable="true"],[role="slider"]'))return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,lastY:event.clientY,lastAt:now(),startedAt:now(),
      height:card.getBoundingClientRect().height,scroller:scrollContainer(event.target),moved:false,sheetMoved:false,velocity:0,scrollVelocity:0};
  }
  function move(event){
    const current=drag;if(!current||event.pointerId!==current.id)return;
    const dx=event.clientX-current.x,dy=event.clientY-current.y;
    if(!current.moved){
      if(Math.max(Math.abs(dx),Math.abs(dy))<8)return;
      if(Math.abs(dx)>Math.abs(dy)*1.1){ignoreClickUntil=now()+450;drag=undefined;return;}
      if(now()-current.startedAt>450&&doc.getSelection?.()?.isCollapsed===false){drag=undefined;return;}
      current.moved=true;card.dataset.dragging='true';
      doc.getSelection?.()?.removeAllRanges?.();
      try{card.setPointerCapture?.(current.id);}catch{}
    }
    prevent(event);
    const time=now(),elapsed=Math.max(8,time-current.lastAt),points=getPoints();
    let delta=current.lastY-event.clientY;
    const before=current.height,scroller=current.scroller,oldScroll=scroller?.scrollTop||0;
    if(delta<0&&scroller){
      const used=Math.min(-delta,Math.max(0,scroller.scrollTop));
      scroller.scrollTop-=used;delta+=used;
    }
    const next=clamp(current.height+delta,points.peek,points.full),resized=next-current.height;
    current.height=next;delta-=resized;
    if(resized)current.sheetMoved=true;
    card.style.setProperty('--drag-height',next+'px');
    if(delta>0&&scroller){
      const remaining=Math.max(0,scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop);
      scroller.scrollTop+=Math.min(delta,remaining);
    }
    current.velocity=clamp((event.clientY-current.lastY)/elapsed,-3,3);
    current.scrollVelocity=scroller?clamp((scroller.scrollTop-oldScroll)/elapsed,-3,3):0;
    if(Math.abs(next-before)>0.1)current.scrollVelocity=0;
    current.lastY=event.clientY;current.lastAt=time;
  }
  function glide(scroller,velocity){
    if(!scroller||Math.abs(velocity)<.08||view.matchMedia('(prefers-reduced-motion:reduce)').matches)return;
    let last=now();
    const step=()=>{
      momentum=undefined;
      if(!isMobile()||getSnap()!=='full'||!card.contains(scroller))return;
      const time=now(),elapsed=clamp(time-last,1,32),before=scroller.scrollTop;
      scroller.scrollTop=clamp(before+velocity*elapsed,0,Math.max(0,scroller.scrollHeight-scroller.clientHeight));
      velocity*=Math.exp(-elapsed/280);last=time;
      if(Math.abs(velocity)>.03&&Math.abs(scroller.scrollTop-before)>.1)momentum=view.requestAnimationFrame(step);
    };
    momentum=view.requestAnimationFrame(step);
  }
  function end(event){
    const current=drag;if(!current||event.pointerId!==current.id)return;
    drag=undefined;release(current);
    if(!current.moved)return;
    prevent(event);ignoreClickUntil=now()+450;
    const points=getPoints(),recent=now()-current.lastAt<100;
    const projected=current.height-(recent?current.velocity*140:0);
    const snap=current.sheetMoved?Object.keys(points).sort((a,b)=>Math.abs(points[a]-projected)-Math.abs(points[b]-projected))[0]:getSnap();
    setSnap(snap);
    if(snap==='full'&&recent)glide(current.scroller,current.scrollVelocity);
  }
  function click(event){if(event.detail!==0&&now()<ignoreClickUntil){event.preventDefault();event.stopImmediatePropagation();}}
  function blur(event){if(event.target===view)cancel();}
  function visibility(){if(doc.hidden)cancel();}
  listen(card,'pointerdown',start);
  listen(doc,'pointermove',move);listen(doc,'pointerup',end);
  listen(doc,'pointercancel',event=>{if(drag?.id===event.pointerId)cancel();});
  listen(card,'click',click);listen(card,'contextmenu',cancel);
  listen(card,'dragstart',event=>{if(drag)event.preventDefault();});
  listen(view,'blur',blur);listen(view,'resize',cancel);listen(doc,'visibilitychange',visibility);
  const observer=view.MutationObserver?new view.MutationObserver(cancel):null;
  observer?.observe(card,{attributes:true,attributeFilter:['data-content']});
  return {cancel,cleanup(){cancel();observer?.disconnect();for(const [target,type,handler] of listeners)target.removeEventListener(type,handler,options);}};
}
