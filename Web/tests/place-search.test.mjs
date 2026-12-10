import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlaceIndex,mergeSuggestions} from '../dist/place-search-engine.mjs';
const rows=[
 ['chada','CHADA','260 6 Avenue · Manhattan 10014',40.72909,-74.00247,'+16466593569','Thai restaurant'],
 ['museum','Metropolitan Museum of Art','1000 5th Avenue · Manhattan',40.7794,-73.9632,'','Museum','',['The Met']],
 ['cafe','Café Test','20 Test Street · Brooklyn',40.7,-73.99,'','Cafe'],
 ['intersection','96 St & Lexington Ave','Upper East Side',40.785,-73.9518],
 ['other','Store','961 Lexington Avenue · Manhattan',40.77,-73.96]
];
test('local suggestions cover names, aliases, accents, street abbreviations and intersections',()=>{
 const index=createPlaceIndex(rows);
 for(const [query,id] of [['chada nyc','chada'],['the met','museum'],['cafe','cafe'],['260 6th ave','chada'],['96 lex','intersection']])assert.equal(index.search(query)[0]?.id,id,query);
 assert.deepEqual(index.search('unknown place'),[]);assert.deepEqual(index.search('c'),[]);
});
test('a one-character typo or transposition can still find the intended place',()=>{
 const index=createPlaceIndex(rows);
 assert.equal(index.search('chdaa')[0]?.id,'chada');
 assert.equal(index.search('chada')[0].phone,'+16466593569');
});
test('nearby branches with distinct addresses remain selectable, while duplicate records combine details',()=>{
 const first={id:'city',name:'Corner Cafe',neighborhood:'100 Test St · Manhattan',coordinate:{latitude:40.75,longitude:-73.98},phone:'+12125550100'};
 const duplicate={...first,id:'osm',website:'https://example.com/',phone:undefined};
 const branch={...first,id:'branch',neighborhood:'102 Test St · Manhattan',coordinate:{latitude:40.7501,longitude:-73.98}};
 const result=mergeSuggestions([[first],[duplicate,branch]],'corner cafe');
 assert.equal(result.length,2);assert.equal(result[0].website,'https://example.com/');
 assert(result.some(place=>place.id==='branch'));assert.equal(first.website,undefined);
});
test('broader address-provider results remain available alongside instant local matches',()=>{
 const local=createPlaceIndex(rows).search('chada'),remote={id:'remote',name:'Another Chada',neighborhood:'Queens',coordinate:{latitude:40.76,longitude:-73.9}};
 assert(mergeSuggestions([local,[remote]],'chada').some(place=>place.id==='remote'));
});
