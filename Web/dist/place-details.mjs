export function placeInformation(place){
  const maps=new URL('https://www.google.com/maps/search/');
  maps.search=new URLSearchParams({api:'1',query:[place.name,place.neighborhood,'New York'].filter(Boolean).join(', ')}).toString();
  const digits=String(place.phone||'').replace(/\D/g,'');
  const national=digits.length===11&&digits.startsWith('1')?digits.slice(1):digits;
  const phone=/^[2-9]\d{2}[2-9]\d{6}$/.test(national)?{
    label:`(${national.slice(0,3)}) ${national.slice(3,6)}-${national.slice(6)}`,href:'tel:+1'+national
  }:null;
  let website;
  try{const url=new URL(place.website);if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)website=url.href;}catch{}
  return {address:place.neighborhood||'New York City',category:place.category||'Place in New York City',phone,website,mapsURL:maps.href};
}
