#!/usr/bin/env python3
"""Extract named NYC destinations from an OSM PBF with pyosmium.

Usage: python build-place-catalog.py INPUT.osm.pbf [OUTPUT.json]
Coordinates for ways are representative centers, not verified entrances.
"""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
import osmium

source = Path(sys.argv[1])
target = Path(sys.argv[2] if len(sys.argv) > 2 else 'Backend/data/map-places.json')

class Places(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.places = []

    def selected(self, tags):
        return bool(tags.get('name') and (any(tags.get(key) for key in ['shop', 'amenity', 'tourism', 'leisure', 'office']) or tags.get('railway') in ['station', 'halt'] or tags.get('building') not in [None, 'no', 'yes']))

    def add(self, item, kind, latitude, longitude, identifier=None):
        if not (40.48 <= latitude <= 40.94 and -74.27 <= longitude <= -73.67):
            return
        tags = dict(item.tags)
        category = next((tags[key] for key in ['shop', 'amenity', 'tourism', 'leisure', 'office', 'railway'] if tags.get(key)), 'landmark').replace('_', ' ').capitalize()
        address = ' '.join(filter(None, [tags.get('addr:housenumber'), tags.get('addr:street')]))
        area = ' '.join(filter(None, [tags.get('addr:city', 'New York City'), tags.get('addr:postcode')]))
        place = {'id': f'geo-{kind}{identifier if identifier is not None else item.id}', 'name': tags['name'][:180], 'neighborhood': ' · '.join(filter(None, [address, area])),
                 'coordinate': {'latitude': round(latitude, 7), 'longitude': round(longitude, 7)}, 'selectable': True,
                 'category': category, 'detailsSource': 'OpenStreetMap'}
        for field, choices in [('phone', ['contact:phone', 'phone']), ('website', ['contact:website', 'website'])]:
            value = next((tags[key] for key in choices if tags.get(key)), None)
            if value:
                place[field] = value[:300]
        aliases = list(dict.fromkeys(value.strip() for key in ['name:en', 'short_name', 'alt_name', 'official_name', 'brand'] for value in tags.get(key, '').split(';') if value.strip() and value.strip() != place['name']))[:5]
        if 'metropolitan museum of art' in place['name'].lower():
            aliases = list(dict.fromkeys(aliases + ['The Met', 'Met Museum']))
        if aliases:
            place['aliases'] = aliases
        self.places.append(place)

    def node(self, node):
        if self.selected(node.tags) and node.location.valid():
            self.add(node, 'N', node.location.lat, node.location.lon)

    def way(self, way):
        if not self.selected(way.tags):
            return
        points = [(node.location.lat, node.location.lon) for node in way.nodes if node.location.valid()]
        if points:
            self.add(way, 'W', (min(p[0] for p in points)+max(p[0] for p in points))/2, (min(p[1] for p in points)+max(p[1] for p in points))/2)

    def area(self, area):
        # Large museums, parks and campuses are often mapped as relations.
        if area.from_way() or not self.selected(area.tags):
            return
        points = [(node.location.lat, node.location.lon) for ring in area.outer_rings() for node in ring if node.location.valid()]
        if points:
            self.add(area, 'R', (min(p[0] for p in points)+max(p[0] for p in points))/2, (min(p[1] for p in points)+max(p[1] for p in points))/2, area.orig_id())

with osmium.io.Reader(str(source)) as reader:
    timestamp = reader.header().get('osmosis_replication_timestamp')
handler = Places()
handler.apply_file(str(source), locations=True, idx='flex_mem')
if len(handler.places) < 10000:
    raise RuntimeError('Incomplete place catalog; previous snapshot kept.')
result = {'schemaVersion': 1, 'source': 'https://download.bbbike.org/osm/bbbike/NewYork/', 'license': 'ODbL-1.0',
          'dataUpdatedAt': timestamp, 'fetchedAt': datetime.now(timezone.utc).isoformat(), 'places': sorted(handler.places, key=lambda place: place['id'])}
target.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':'))+'\n')
print(f'Saved {len(handler.places)} named places from OSM data dated {timestamp}.')
