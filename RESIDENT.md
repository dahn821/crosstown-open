# Dedicated NYC routing

The resident deployment keeps a NYC MOTIS graph and current MTA/Citi Bike reports in memory. It removes the shared Transitous request path and serverless startup from route searches. The public Netlify site still uses Transitous until a resident host is provisioned and verified.

## Run with Docker

Use the sanitized [public repository](https://github.com/dahn821/crosstown-open), Docker Engine with Compose, and Node.js 24 or newer. The MOTIS image is pinned to the official 2.11.4 multi-platform digest. The API uses the same bounded route comparisons and live-feed validation as the community deployment.

```bash
npm ci
node --use-env-proxy scripts/prepare-resident.mjs
export CROSSTOWN_ROUTING_GRAPH="$PWD/.cache/motis-nyc/graph"
export CROSSTOWN_ROUTING_INPUT="$PWD/.cache/motis-nyc/data"
docker compose -f compose.resident.yml up -d --build api
```

Open `http://localhost:4181` and check `/api/health`. Initial downloads and graph preparation take several minutes and depend on network speed. The preparation command downloads the NYC BBBike OSM extract and all seven official MTA subway/bus GTFS archives. It verifies the OSM download checksum. The processed graph measured about 545 MB. Inputs, retained graphs, Docker images, and build space require additional disk space.

For live buses, set `MTA_BUS_TIME_KEY` privately in a restricted environment file and pass it with `docker compose --env-file PATH`. The key is a runtime value, excluded from the image and public source. Do not place it in a command argument or commit it. The app keeps the routing engine on its private Docker network and binds the public API to loopback by default.

## HTTPS on an always-on host

Copy the public source, processed graph, and public input directory to a Linux server. Set the two absolute routing paths above, `CROSSTOWN_HOSTNAME` to a DNS hostname pointing at the server, and `CROSSTOWN_PUBLIC_URL` to its HTTPS origin. Start the `https` profile:

```bash
docker compose --env-file PATH -f compose.resident.yml --profile https up -d --build
```

Allow inbound TCP 80/443 for Caddy. Keep the MOTIS port and API container port private. Verify HTTPS, current feeds, actual complete routes, and phone-to-server timing before switching users. Netlify may continue serving the existing deployment while this separate host is tested. No resident cloud server has been created.

Oracle documents [Always Free A1 resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), subject to eligible home-region capacity and account limits. Current documentation lists 2 OCPUs and 12 GB total, equivalent to the monthly allowances. The 1 GB AMD Micro shape has a 1/8 OCPU baseline. The container test does not establish that Micro will meet the one-second goal. Do not provision paid substitutes when free capacity is unavailable.

## Refresh data

Rebuild at least weekly for planned subway changes. The generated timetable spans 16 days from the import date. The server does not rebuild itself automatically. `--reuse-inputs` is for reproducing an existing snapshot, not a schedule refresh.

```bash
node --use-env-proxy scripts/prepare-resident.mjs
docker compose --env-file PATH -f compose.resident.yml up -d --force-recreate motis api
```

The preparer builds a separate graph, retains the previous graph, and installs the replacement after a successful import. Restart the containers to use it. OSM is reused between rebuilds; to update streets, move the old `nyc.osm.pbf` aside before preparation. Back up Caddy's certificate volumes during host maintenance.

## Measured performance and limits

On December 9, 2026, five distinct public-landmark pairs completed in 166–646 milliseconds in the local Mac process, including result serialization and parsing. All five had zero Crosstown route-cache hits and no failed comparisons. A complete local HTTP stream took 634 milliseconds for an uncached Penn Station to 96th/Lexington comparison. These observations used an already loaded graph and fresh real feeds.

A separate ARM64 Linux test capped each container at 384 MB and one CPU. Its fresh complete Penn-to-96th/Lexington HTTP comparisons took 1.41–1.46 seconds. Both comparisons finished without provider failures or route-cache hits. Immediate repeated requests were faster. These samples do not establish a consistent subsecond result on a free VM, under load, or on an iPhone over cellular data. The graph's live validation uses direct MTA stop reports; the MOTIS import itself contains published schedules.

After coalescing interim updates and reproducing the graph with the portable Docker import, the five-pair full HTTP benchmark took 1,289, 1,118, 1,092, 920, and 590 milliseconds in the order listed in the benchmark. Every comparison completed with zero route-cache hits and zero provider failures. The containers had no OOM termination or restart during that check; memory snapshots showed about 373 MB for MOTIS and 307 MB for the API. The configured limits are a measured test configuration, not a guarantee of production capacity.

To measure the actual HTTP service with five distinct pairs:

```bash
node --use-env-proxy scripts/benchmark-resident-http.mjs http://127.0.0.1:4181
```

Restart the API container first to clear its route cache. This benchmark checks that the API identifies a dedicated router, reports complete results, and records cache hits and provider failures. Output goes to `artifacts/resident-http-benchmark.json`. It does not time address lookup or phone rendering. Route search remains bounded and does not prove a global optimum.

MOTIS is [open source](https://github.com/motis-project/motis). OSM data is © OpenStreetMap contributors under the ODbL, distributed here via [BBBike](https://download.bbbike.org/osm/bbbike/NewYork/). MTA data retains its [source terms](https://www.mta.info/developers).
