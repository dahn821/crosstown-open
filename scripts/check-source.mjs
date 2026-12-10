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
  'Web/dist/location-map.mjs',
  'Web/dist/map-gestures.mjs',
  'Web/dist/map-camera.mjs',
  'Web/dist/map-camera.css',
  'Web/dist/journey.css',
  'Web/dist/journey-navigation.mjs',
  'Web/dist/live-navigation.mjs',
  'Web/dist/manifest.webmanifest',
  'scripts/serve-map-check.mjs',
  'Web/tests/browser/fixtures/map-camera.html',
];

await Promise.all(required.map(name => access(new URL(name, root))));
console.log('Crosstown web assets and public NYC data are ready.');
