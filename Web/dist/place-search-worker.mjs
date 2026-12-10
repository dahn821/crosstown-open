import {placeIndexURL} from './place-index-info.mjs';
import {createPlaceIndex} from './place-search-engine.mjs';
const index=fetch(new URL(placeIndexURL,import.meta.url),{cache:'force-cache',signal:AbortSignal.timeout(15000)}).then(async response=>{
  if(!response.ok)throw Error('Local places unavailable');
  const bytes=new Uint8Array(await response.arrayBuffer());
  // Static gzip avoids a large uncompressed first download. A host may already
  // decode Content-Encoding, so inspect the bytes before decompressing them.
  const data=bytes[0]===31&&bytes[1]===139?
    await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json():
    JSON.parse(new TextDecoder().decode(bytes));
  return createPlaceIndex(data.rows);
});
index.then(value=>postMessage({type:'ready',count:value.size}),()=>postMessage({type:'unavailable'}));
self.onmessage=async({data})=>{
  try{
    const catalog=await index,start=performance.now(),places=catalog.search(data.query,data.near);
    postMessage({type:'result',id:data.id,places,elapsedMs:Math.round((performance.now()-start)*10)/10});
  }catch{postMessage({type:'result',id:data.id,places:[],unavailable:true});}
};
