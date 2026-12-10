import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {restaurantDataset,restaurantEndpoint,restaurantPlaces} from '../Backend/places.mjs';

const metadataURL='https://data.cityofnewyork.us/api/views/43nn-pn8j.json';
async function get(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(60000),headers:{'User-Agent':'Crosstown/0.2 public restaurant directory refresh'}});
  if(!response.ok)throw Error('NYC restaurant directory returned '+response.status);
  return response.json();
}
const metadata=await get(metadataURL),rows=[],pageSize=10000;
const fields='camis,dba,boro,building,street,zipcode,latitude,longitude,phone,cuisine_description';
for(let offset=0;;offset+=pageSize){
  if(offset>=100000)throw Error('Unexpected restaurant directory size; the previous index was kept.');
  const url=new URL(restaurantEndpoint);
  url.search=new URLSearchParams({'$select':fields+',max(inspection_date) AS latest_inspection','$group':fields,'$order':'camis ASC,latest_inspection DESC','$limit':String(pageSize),'$offset':String(offset),'$where':'dba IS NOT NULL AND latitude IS NOT NULL AND longitude IS NOT NULL'}).toString();
  const page=await get(url);if(!Array.isArray(page))throw Error('Invalid NYC restaurant response');
  rows.push(...page);console.log(`Read ${rows.length} restaurant records.`);
  if(page.length<pageSize)break;
}
const latestMetadata=await get(metadataURL);
if(metadata.rowsUpdatedAt!==latestMetadata.rowsUpdatedAt)throw Error('The city directory changed during download. Rerun the refresh; the previous index was kept.');
const restaurants=restaurantPlaces(rows);
if(restaurants.length<10000)throw Error('Incomplete NYC restaurant directory; the previous index was kept.');
const index={schemaVersion:1,source:restaurantDataset,dataUpdatedAt:new Date(metadata.rowsUpdatedAt*1000).toISOString(),fetchedAt:new Date().toISOString(),restaurants};
const target=new URL('../Backend/data/restaurants.json',import.meta.url),temporary=fileURLToPath(target)+'.tmp-'+process.pid;
try{await fs.writeFile(temporary,JSON.stringify(index)+'\n',{flag:'wx'});await fs.rename(temporary,target);}finally{await fs.rm(temporary,{force:true});}
console.log(`Saved ${restaurants.length} searchable restaurants. City data updated ${index.dataUpdatedAt}.`);
