import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),web=path.join(root,'Web/dist');
const fixture=path.join(root,'Web/tests/browser/fixtures/map-camera.html');
const sheetFixture=path.join(root,'Web/tests/browser/fixtures/sheet.html');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript',
  '.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    const file=url.pathname==='/'?fixture:url.pathname==='/sheet'?sheetFixture:path.resolve(web,url.pathname.replace(/^\/dist\//,''));
    if(file!==fixture&&file!==sheetFixture&&(!url.pathname.startsWith('/dist/')||!file.startsWith(web+path.sep)))throw Error('Not found');
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(await fs.readFile(file));
  }catch{res.writeHead(404).end('Not found');}
}).listen(Number(process.env.CROSSTOWN_MAP_CHECK_PORT||4182),'127.0.0.1',function(){
  console.log(`Map checks: http://127.0.0.1:${this.address().port}`);
  console.log(`Sheet checks: http://127.0.0.1:${this.address().port}/sheet`);
});
