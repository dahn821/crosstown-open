export function rewriteBasemap(bytes,host,publicURL=process.env.CROSSTOWN_PUBLIC_URL){
  const url=new URL(publicURL||'http://'+host);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('CROSSTOWN_PUBLIC_URL must be the public HTTP or HTTPS origin.');
  return Buffer.from(bytes.toString().replaceAll('https://tiles.openfreemap.org/',url.origin+'/basemap/'));
}
