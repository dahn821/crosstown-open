export const normalizeSearch=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').replace(/\b(\d+)(?:st|nd|rd|th)\b/g,'$1').replace(/\bavenue\b/g,'ave').replace(/\bstreet\b/g,'st').replace(/\bboulevard\b/g,'blvd').trim();
function queryTerms(query){
  return normalizeSearch(query).replace(/(?:\s+in)?\s+(?:nyc|new york(?: city)?)$/,'').split(' ').filter(word=>word&&!['the','and','in'].includes(word));
}
function entry(place){
  const names=[...new Set([place.name,...(place.aliases||[])].flatMap(value=>{const normalized=normalizeSearch(value);return [normalized,normalized.replace(/^the /,'')];}))];
  return {place,names,words:[...new Set(normalizeSearch([place.name,...(place.aliases||[]),place.neighborhood].join(' ')).split(' '))]};
}
const wordMatches=(word,token)=>/^\d+$/.test(word)&&/^\d+$/.test(token)?word===token:word.startsWith(token);
function matches(record,tokens){return tokens.every(token=>record.words.some(word=>wordMatches(word,token)));}
function editApart(a,b){
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,edits=0;
  while(i<a.length&&j<b.length){
    if(a[i]===b[j]){i++;j++;continue;}
    if(++edits>1)return false;
    if(a.length===b.length&&a[i]===b[j+1]&&a[i+1]===b[j]){i+=2;j+=2;}
    else if(a.length>b.length)i++;
    else if(b.length>a.length)j++;
    else{i++;j++;}
  }
  return edits+(i<a.length||j<b.length?1:0)<=1;
}
function rank(record,tokens){
  const query=tokens.join(' '),names=record.names;
  if(names.some(name=>name===query))return 1000;
  if(names.some(name=>name.startsWith(query)))return 850;
  if(names.some(name=>name.includes(query)))return 750;
  if(tokens.every(token=>names.some(name=>name.split(' ').some(word=>word.startsWith(token)))))return 650;
  return matches(record,tokens)?500:100;
}
const distance=(a,b)=>a&&b?Math.hypot((a.latitude-b.latitude)*111200,(a.longitude-b.longitude)*84200):0;
function duplicate(a,b){
  if(a.id===b.id)return true;
  if(normalizeSearch(a.name)!==normalizeSearch(b.name)||distance(a.coordinate,b.coordinate)>=75)return false;
  const address=place=>normalizeSearch(place.neighborhood?.split(' · ')[0]||'');
  const first=address(a),second=address(b);
  return !/^\d/.test(first)||!/^\d/.test(second)||first===second;
}
export function mergeSuggestions(groups,query,near,limit=12){
  const tokens=queryTerms(query),ranked=groups.flat().map(place=>({place,score:rank(entry(place),tokens)+(/^(museum|park|station|attraction|theatre)$/i.test(place.category||'')?20:0)}));
  ranked.sort((a,b)=>b.score-a.score||distance(a.place.coordinate,near)-distance(b.place.coordinate,near)||a.place.name.localeCompare(b.place.name));
  const result=[];
  for(const {place} of ranked){
    const existing=result.find(item=>duplicate(item,place));
    if(existing){for(const key of ['phone','website','category'])if(!existing[key]&&place[key])existing[key]=place[key];continue;}
    result.push({...place});if(result.length===limit)break;
  }
  return result;
}
export function createPlaceIndex(rows){
  const entries=rows.map(row=>entry({id:row[0],name:row[1],neighborhood:row[2],coordinate:{latitude:row[3],longitude:row[4]},selectable:true,
    ...row[5]?{phone:row[5]}:{},...row[6]?{category:row[6]}:{},...row[7]?{website:row[7]}:{},...row[8]?.length?{aliases:row[8]}:{},...row[9]?{detailsSource:row[9]}:{}}));
  const prefixes=new Map();
  entries.forEach((record,index)=>{
    for(const prefix of new Set(record.words.map(word=>word.slice(0,3)))){
      const bucket=prefixes.get(prefix);if(bucket)bucket.push(index);else prefixes.set(prefix,[index]);
    }
  });
  function candidates(token){
    if(token.length>=3)return prefixes.get(token.slice(0,3))||[];
    return [...new Set([...prefixes].filter(([prefix])=>prefix.startsWith(token)).flatMap(([,indices])=>indices))];
  }
  return {size:entries.length,search(query,near,limit=12){
    const tokens=queryTerms(query);if(!tokens.length||normalizeSearch(query).length<2)return [];
    const buckets=tokens.map(candidates).sort((a,b)=>a.length-b.length);
    const records=buckets[0].map(index=>entries[index]).filter(record=>matches(record,tokens));
    let places=records.map(record=>record.place);
    if(!places.length&&tokens.length===1&&tokens[0].length>=4){
      const token=tokens[0],fuzzy=candidates(token.slice(0,2)).map(index=>entries[index]).filter(record=>record.words.some(word=>editApart(word,token)));
      places=[...places,...fuzzy.map(record=>record.place)];
    }
    return mergeSuggestions([places],query,near,limit);
  }};
}
