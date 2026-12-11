import {access} from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const required = [
  'Backend/data/nyc-lookup.json',
  'Backend/data/restaurants.json',
  'Backend/data/shapes.json',
  'Backend/data/station-entrances.json',
  'Backend/data/bus-corridors.json',
  'Backend/community-server.mjs',
  'netlify/functions/api.mjs',
  'Web/dist/index.html',
  'Web/dist/app.mjs',
  'Web/dist/route-search.mjs',
  'Web/dist/route-preparation.mjs',
  'Web/dist/place-details.mjs',
  'Web/dist/place-details.css',
  'Web/dist/map-framing.mjs',
  'Web/dist/place-search-engine.mjs',
  'Web/dist/local-place-search.mjs',
  'Web/dist/place-search-worker.mjs',
  'Web/dist/place-index-info.mjs',
  'Web/dist/location-map.mjs',
  'Web/dist/map-gestures.mjs',
  'Web/dist/sheet-gestures.mjs',
  'Web/dist/map-camera.mjs',
  'Web/dist/map-camera.css',
  'Web/dist/journey.css',
  'Web/dist/journey-navigation.mjs',
  'Web/dist/live-navigation.mjs',
  'Web/dist/manifest.webmanifest',
  'scripts/serve-map-check.mjs',
  'Web/tests/browser/fixtures/map-camera.html',
  'Web/tests/browser/fixtures/sheet.html',
];

await Promise.all(required.map(name => access(new URL(name, root))));
const {placeIndexURL}=await import(new URL('Web/dist/place-index-info.mjs',root));
await access(new URL(placeIndexURL,new URL('Web/dist/',root)));
console.log('Crosstown web assets and public NYC data are ready.');
