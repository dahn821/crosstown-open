export function createLocalPlaceSearch(){
  let worker,sequence=0,ready=false;
  const waiting=new Map();
  try{
    worker=new Worker(new URL('./place-search-worker.mjs',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      if(data.type==='ready'){ready=true;document.querySelector('#app').dataset.placeIndex='ready';return;}
      if(data.type==='result'){waiting.get(data.id)?.(data);waiting.delete(data.id);}
      if(data.type==='unavailable')fail();
    };
    worker.onerror=fail;
  }catch{}
  function fail(){ready=false;worker?.terminate();worker=null;for(const resolve of waiting.values())resolve({places:[],unavailable:true});waiting.clear();}
  return {get ready(){return ready;},search(query,near){
    if(!worker)return Promise.resolve({places:[],unavailable:true});
    const id=++sequence;
    return new Promise(resolve=>{waiting.set(id,resolve);worker.postMessage({id,query,near});});
  }};
}
