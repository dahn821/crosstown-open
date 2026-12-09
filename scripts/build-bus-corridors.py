"""Build bus route patterns from official MTA GTFS, without live or personal data."""
import argparse
import csv
import io
import json
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

parser = argparse.ArgumentParser()
parser.add_argument('--input', type=Path, required=True)
parser.add_argument('--output', type=Path, default=Path('Backend/data/bus-corridors.json'))
args = parser.parse_args()
stops, routes = {}, {}

for name in ['manhattan', 'b', 'bx', 'q', 'si', 'busco']:
    with ZipFile(args.input / (name + '.gtfs.zip')) as archive:
        def rows(file):
            with archive.open(file) as stream:
                yield from csv.DictReader(io.TextIOWrapper(stream, encoding='utf-8-sig'))

        catalog = {row['route_id']: row for row in rows('routes.txt') if row['route_type'] == '3'}
        representatives, trips = {}, {}
        for trip in rows('trips.txt'):
            if trip['route_id'] not in catalog:
                continue
            key = (trip['route_id'], trip.get('direction_id', ''), trip.get('shape_id', ''), trip.get('trip_headsign', ''))
            if key not in representatives:
                representatives[key] = trip
                trips[trip['trip_id']] = {'trip': trip, 'stops': []}
        for row in rows('stop_times.txt'):
            if row['trip_id'] in trips:
                trips[row['trip_id']]['stops'].append((int(row['stop_sequence']), row['stop_id'], row.get('pickup_type', '0') in ('', '0'), row.get('drop_off_type', '0') in ('', '0')))
        needed_stops = {stop for item in trips.values() for _, stop, _, _ in item['stops']}
        for stop in rows('stops.txt'):
            if stop['stop_id'] in needed_stops:
                stops[stop['stop_id']] = {'name': stop['stop_name'], 'latitude': float(stop['stop_lat']), 'longitude': float(stop['stop_lon'])}
        needed_shapes = {trip['shape_id'] for trip in representatives.values()}
        shapes = {shape: [] for shape in needed_shapes}
        for row in rows('shapes.txt'):
            if row['shape_id'] in shapes:
                shapes[row['shape_id']].append((int(row['shape_pt_sequence']), round(float(row['shape_pt_lat']), 5), round(float(row['shape_pt_lon']), 5)))
        for item in trips.values():
            trip = item['trip']
            route = catalog[trip['route_id']]
            line = route['route_short_name']
            result = routes.setdefault(line, {'agency': route['agency_id'], 'description': route['route_desc'], 'patterns': []})
            points = [[lat, lon] for _, lat, lon in sorted(shapes.get(trip['shape_id'], []))]
            ids = [stop for _, stop, _, _ in sorted(item['stops'])]
            if len(points) > 1 and len(ids) > 1:
                result['patterns'].append({'directionId': int(trip.get('direction_id') or 0), 'headsign': trip.get('trip_headsign', ''), 'stops': ids, 'pickupStops': [stop for _, stop, pickup, _ in sorted(item['stops']) if pickup], 'dropOffStops': [stop for _, stop, _, drop in sorted(item['stops']) if drop], 'points': points})
        print(name, len(trips), 'route patterns', flush=True)

result = {'source': 'https://www.mta.info/developers', 'retrievedAt': datetime.now(timezone.utc).isoformat(), 'stops': stops, 'routes': routes}
args.output.parent.mkdir(parents=True, exist_ok=True)
temporary = args.output.with_suffix('.partial')
temporary.write_text(json.dumps(result, separators=(',', ':')))
temporary.replace(args.output)
print(len(routes), 'bus lines;', len(stops), 'stops;', args.output.stat().st_size, 'bytes', flush=True)
