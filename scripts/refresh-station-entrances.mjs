import fs from 'node:fs/promises';
import crypto from 'node:crypto';

const source='https://data.ny.gov/resource/i9wp-a4ja.json';
const url=new URL(source);
url.searchParams.set('$limit','5000');
const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
if(!response.ok)throw Error('MTA entrance download failed.');
const rows=await response.json();
if(!Array.isArray(rows)||rows.length<1500)throw Error('The MTA entrance extract was incomplete.');
const entrances=rows.flatMap(row=>{
  const latitude=Number(row.entrance_latitude),longitude=Number(row.entrance_longitude);
  if(!row.gtfs_stop_id||!Number.isFinite(latitude)||!Number.isFinite(longitude))return [];
  const stopIds=row.gtfs_stop_id.split(/[, ]+/).filter(Boolean);
  const key=[...stopIds,latitude,longitude,row.entrance_type].join('|');
  return [{id:crypto.createHash('sha256').update(key).digest('hex').slice(0,12),stopIds,
    name:row.constituent_station_name,type:row.entrance_type,
    entry:row.entry_allowed==='YES',exit:row.exit_allowed==='YES',coordinate:{latitude,longitude}}];
});
const output=new URL('../Backend/data/station-entrances.json',import.meta.url);
const temporary=new URL(output.href+'.partial');
await fs.writeFile(temporary,JSON.stringify({source,retrievedAt:new Date().toISOString(),entrances}));
await fs.rename(temporary,output);
console.log('Saved '+entrances.length+' official MTA entrance and exit points.');
