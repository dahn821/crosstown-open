import {searchRoutes} from './route-search.mjs';

// A single, short-lived preparation is claimed by Directions. Do not search for
// every autocomplete suggestion or reuse old live departures on later refreshes.
export function createRoutePreparation({searcher=searchRoutes,now=Date.now,maxAgeMs=20000}={}){
  let active;
  const key=request=>JSON.stringify(request);
  const usable=(entry,request)=>entry&&entry.key===key(request)&&!entry.error&&!entry.controller.signal.aborted&&
    now()-(entry.completedAt??entry.startedAt)<(entry.completedAt!=null?maxAgeMs:maxAgeMs+10000);
  function cancel(){const old=active;active=undefined;old?.controller.abort();}
  function prepare(request,onUpdate=()=>{}){
    if(usable(active,request)){active.onUpdate=onUpdate;publish(active);return;}
    cancel();
    const entry={key:key(request),startedAt:now(),controller:new AbortController(),listeners:new Set(),onUpdate};
    active=entry;
    entry.promise=Promise.resolve().then(()=>searcher(request,{signal:entry.controller.signal,onProgress:plan=>{
      entry.progress=plan;
      for(const listener of entry.listeners)listener(plan);
      publish(entry);
    }})).then(result=>{entry.result=result;entry.completedAt=now();publish(entry);return result;},error=>{entry.error=error;publish(entry);throw error;});
    // Browsing a place does not obligate the user to open its directions.
    entry.promise.catch(()=>{});
    publish(entry);
  }
  function publish(entry){
    if(entry!==active)return;
    entry.onUpdate({status:entry.error?'error':entry.result?'ready':'loading',progress:entry.progress,result:entry.result,
      remainingMs:entry.completedAt==null?null:Math.max(0,maxAgeMs-(now()-entry.completedAt))});
  }
  async function search(request,{signal,onProgress}={}){
    signal?.throwIfAborted();
    const entry=active;active=undefined;
    if(!usable(entry,request)){entry?.controller.abort();return searcher(request,{signal,onProgress});}
    const abort=()=>entry.controller.abort();
    signal?.addEventListener('abort',abort,{once:true});
    if(onProgress)entry.listeners.add(onProgress);
    try{
      if(entry.progress)onProgress?.(entry.progress);
      const result=await entry.promise;
      signal?.throwIfAborted();
      return result;
    }finally{
      if(onProgress)entry.listeners.delete(onProgress);
      signal?.removeEventListener('abort',abort);
    }
  }
  return {prepare,search,cancel};
}
