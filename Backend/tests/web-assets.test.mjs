import test from 'node:test';
import assert from 'node:assert/strict';
import {rewriteBasemap} from '../web-assets.mjs';
test('proxied vector styles retain absolute HTTPS sprite, glyph, and source URLs',()=>{
 const bytes=Buffer.from(JSON.stringify({sprite:'https://tiles.openfreemap.org/sprites/example',glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',sources:{street:{url:'https://tiles.openfreemap.org/planet'}}}));
 const style=JSON.parse(rewriteBasemap(bytes,'app:4173','https://crosstown.example.com'));
 assert.equal(style.sprite,'https://crosstown.example.com/basemap/sprites/example');
 assert(style.glyphs.startsWith('https://crosstown.example.com/'));assert(style.sources.street.url.startsWith('https://crosstown.example.com/'));
 assert.equal(JSON.parse(rewriteBasemap(bytes,'127.0.0.1:4180','')).sprite,'http://127.0.0.1:4180/basemap/sprites/example');
 for(const origin of ['ftp://example.com','https://user:secret@example.com','https://example.com/path'])assert.throws(()=>rewriteBasemap(bytes,'app',origin));
});
