import test from 'node:test';
import assert from 'node:assert/strict';
import {placeInformation} from '../dist/place-details.mjs';

test('place information links reviews to the named branch and formats a real US phone number',()=>{
  const result=placeInformation({name:'CHADA',neighborhood:'260 6 Avenue · Manhattan 10014',phone:'+16466593569',category:'Restaurant'});
  assert.deepEqual(result.phone,{label:'(646) 659-3569',href:'tel:+16466593569'});
  const url=new URL(result.mapsURL);assert.equal(url.origin,'https://www.google.com');assert.equal(url.searchParams.get('api'),'1');
  assert.equal(url.searchParams.get('query'),'CHADA, 260 6 Avenue · Manhattan 10014, New York');
  assert.equal(result.category,'Restaurant');
});
test('missing contact information is not fabricated and unsafe website schemes cannot become links',()=>{
  const result=placeInformation({name:'Station',phone:'123',website:'javascript:alert(1)'});
  assert.equal(result.phone,null);assert.equal(result.website,undefined);assert.equal(result.category,'Place in New York City');
  assert.equal(placeInformation({name:'Place',website:'https://example.com/'}).website,'https://example.com/');
  assert.equal(placeInformation({name:'Place',website:'https://user:password@example.com/'}).website,undefined);
});
