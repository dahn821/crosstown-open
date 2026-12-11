# Crosstown

Crosstown combines New York City subway, bus, walking, and biking directions. The web app runs in Safari on iPhone. The SwiftUI client can use the same HTTPS server.

## Run or deploy

1. Install Node.js 24 and run `npm ci` then `npm run dev`.
2. For hosting, create a Netlify project with this repository as the project root. The included `netlify.toml` builds the web app and its Node function. Netlify Blobs enforces a shared cap of 600 Transitous planning requests per rolling 24 hours.
3. Set `MTA_BUS_TIME_KEY` as a secret available to Functions if you have a developer key. It enables direct Bus Time predictions and bus GPS. Without it, enable scheduled transit to see bus route options.
4. For the native app, open `Crosstown.xcodeproj` in Xcode, select the Crosstown scheme, and configure your HTTPS address under **Sources & connection**.

Run `npm test` for backend and web tests and `swift test --package-path Core` for the native core tests.

For an always-on NYC router that avoids the shared provider, see [dedicated routing deployment and measured limits](RESIDENT.md). This is a prepared Docker deployment, separate from the current Netlify site.

## Routing and data

The hosted app sends trip coordinates, timing, and mode settings to [Transitous](https://transitous.org/sources/) for street routes and transit candidates. Crosstown checks reachable transit legs against current MTA stop predictions, checks Citi Bike pickup bikes and return docks, filters by the user's limits, and ranks the remaining options. It searches a bounded set of routes. Use Refresh to request a new plan. Live vehicle markers and nearby departures are fetched independently. Bus markers use reported GPS. Subway markers use reported stations or next stops.

**Best + Fastest** ranks by door-to-door time across enabled modes. The **Subway** and **Bus** tabs show trips that spend most of their riding time on that mode, summed across transfers. **Best + Less outside** compares bike-free subway and bus trips by estimated outdoor time, then by total travel time.

Select a destination to open its place details first. The page shows its address, available phone number and website, a Save action, and links to reviews on Google Maps. Reviews and star ratings are not copied into Crosstown. Routes start preparing for the selected place while this page is open. **Directions** adopts that same pending or recently completed comparison. A new place, origin, time, or preference invalidates preparation. Completed preparations expire after 20 seconds, and later route refreshes request current departures.

Suggestions use a compressed, cached on-device index of 124,518 public records from the NYC restaurant directory and a NYC-area OpenStreetMap extract. Local matching runs in a worker so it does not block the map. Names, alternate names, street abbreviations, and limited typo recovery are supported. Nearby branches with different addresses remain separate. Broader Photon address results load concurrently; an exact local name does not stop that search. The first download still depends on the connection, and the server directory remains available while it loads. Coverage is not identical to Google's proprietary place database.

On phones, drag vertically from anywhere in the bottom sheet, including titles, content and buttons. Swiping up expands it before scrolling; swiping down returns content to the top before lowering the sheet. Buttons still activate on a tap, and a swipe does not activate the button where it started. Horizontal carousels, form controls and keyboard sheet controls remain available. Expanded content has release momentum, which stops on a new touch.

Selected routes automatically fit the available space between the visible controls and route sheet. Fitting adjusts when the sheet or viewport changes. User panning, zooming or rotation pauses automatic framing; **Fit map to route** restores it. Expanding details fully keeps the expanded sheet open. Short trips can zoom closer, and long trips can zoom out to cover the whole journey.

Select a route to highlight it on the map and open its journey outline. **Start navigation** gives on-screen walking and biking directions in the foreground, with prompts to confirm Citi Bike pickup and return and transit boarding and alighting. Crosstown checks the selected live transit trip while you wait or ride. The phone processes navigation fixes in memory. A new search uses your location only when you pick **Find a new route**.

Route options appear as each mode finishes, with **Best so far** while comparisons continue. The map follows the highest-ranked route for the selected preferences and travel mode, including when a better option arrives later. Once comparisons finish, **Best match** is selected automatically. Tapping another route keeps your choice selected until a new search or travel-mode change. Provider calls run with bounded concurrency and reuse street paths and transit candidates in memory. Live transit and dock availability are checked for each search. A cold server or an uncached provider request can still exceed one second.

All map views show the device's current location after location permission is granted. Choosing a different trip origin does not move that indicator. Subway details include station direction signs and tappable entrance or exit locations from the [MTA 2024 entrance and exit inventory](https://data.ny.gov/Transportation/MTA-Subway-Entrances-and-Exits-2024/i9wp-a4ja). Where station geometry permits, front, middle, or rear recommendations are labeled estimates. This inventory does not verify platform stair connections, exact car numbers, accessibility, or temporary closures. Follow station signs. Refresh the bundled entrance inventory with `node scripts/refresh-station-entrances.mjs`.

On the phone web map, tap twice and keep your finger down on the second tap. Slide down to zoom in or up to zoom out. The tapped spot stays anchored while zooming. This works in Directions, Subway, Bus, and Bike; ordinary double taps and two-finger pinch zoom remain available.

Twist two fingers to rotate the map, including while pinching to zoom. A compass appears when the map is rotated; tap it to restore north without changing the center or zoom. It stays available in journey previews and navigation. Labels remain upright, and routes, markers, and their tap targets use the same camera projection. The native iOS maps also support rotation and the system compass.

For browser regression checks against the real map libraries, run `node scripts/serve-map-check.mjs`, open the printed localhost URL, and click **Check touch gestures**. The fixture checks rotation, pinch and one-finger zoom, alignment, route fitting, and navigation panning using public reference coordinates. Open `/sheet` on the same local server and click **Check sheet dragging** for the bottom-sheet interaction checks. It does not query routing or request device location.

Use the separate **Subway**, **Bus**, and **Bike** map tabs to explore current service. Drag the Subway or Bus map beneath its center marker to update the four nearest stops. Tap a stop card to switch its arrival board. Subway uses MTA trip shapes matched to current stop reports, plus MTA route colors and station signage. Bus shows live GPS and Bus Time arrivals. Bike maps the Citi Bike dock network with live counts. In directions, annual Citi Bike members may see an eligible low-assist option for a long bike-only ride. Bike pace settings are stored on the device.

Select a bus line, or open a suggested bus leg's **Live buses on this stretch**, to view lines sharing that directional corridor. For Madison Avenue from Midtown to the Upper East Side, this can include M1, M2, M3, and M4. Each line keeps its own number, GPS markers, boarding stop, and live countdowns. Use **All** or a line chip to filter the map. A related line can board at a different stop; the app labels that difference. Matching requires an actual ordered GTFS path and permitted boarding/alighting. A bus countdown is included only when its reported trip reaches the selected destination stop. Main directions starts with live vehicles off.

The community deployment uses Transitous only for noncommercial, light use under its [API policy](https://transitous.org/api/). For other deployments or commercial use, arrange your own routing provider. Report issues through this repository.

Route requests can contain precise locations. Netlify handles the requests, and Transitous receives the route coordinates. Address searches can go to Photon. The Crosstown server does not write trip history to storage. Saved trips remain on the device. The shared request cap stores request timestamps. Consult [Netlify](https://www.netlify.com/privacy/) and [Transitous](https://transitous.org/privacy/) for their service privacy policies.

## License and attribution

The original Crosstown application code is licensed under [MIT](LICENSE). Third-party software and data retain their respective terms.

- Transitous uses [OpenStreetMap](https://www.openstreetmap.org/copyright) and other [listed data sources](https://transitous.org/sources/). OpenStreetMap data is © OpenStreetMap contributors, available under the ODbL. The map uses [OpenFreeMap](https://openfreemap.org/) and OpenMapTiles with an OpenStreetMap raster fallback.
- Transit schedules, bus and subway stops, station structures, and live reports come from [MTA developer feeds](https://www.mta.info/developers) and [New York State Open Data](https://data.ny.gov/Transportation/MTA-Subway-Stations/39hk-dx4f). Live dock and bike reports come from [Citi Bike GBFS](https://citibikenyc.com/system-data).
- Restaurant names, addresses, and locations come from [NYC restaurant inspection results](https://data.cityofnewyork.us/Health/DOHMH-New-York-City-Restaurant-Inspection-Results/43nn-pn8j). The snapshot reflects active permits at extraction. Place search also uses [Photon](https://photon.komoot.io/) and OpenStreetMap.
- Original vendor licenses for Leaflet, MapLibre GL JS, and the MapLibre/Leaflet adapter are kept in `Web/dist/vendor/`. Apple MapKit provides the native basemap and its attribution.


## Place data

The restaurant snapshot was updated December 9, 2026 and contains 30,713 permit records with available phone numbers. The OpenStreetMap snapshot is dated December 5, 2026 and contributes 93,800 named nodes, ways and areas. Five curated landmarks complete the index. Records from different sources may describe the same place; suggestions merge nearby duplicates without merging distinct street addresses. Way coordinates are representative centers, not verified entrances. Place details, business status and map data can be incomplete or outdated.

The compiled `Web/dist/place-index-*.json.gz` contains public data only. OpenStreetMap-derived data is © OpenStreetMap contributors under the [Open Database License](https://www.openstreetmap.org/copyright). Restaurant data comes from [NYC Open Data](https://data.cityofnewyork.us/Health/DOHMH-New-York-City-Restaurant-Inspection-Results/43nn-pn8j). The application code retains its existing license. To rebuild, refresh restaurants with `node --use-env-proxy scripts/refresh-restaurants.mjs`, extract named destinations from a current [BBBike NYC PBF](https://download.bbbike.org/osm/bbbike/NewYork/) with `python scripts/build-place-catalog.py INPUT.osm.pbf` using pyosmium, then run `node scripts/build-place-index.mjs`. The intermediate `Backend/data/map-places.json` is generated locally and is not needed by the deployed API. Hashed index assets are cached for one year; rebuilding changes the URL.
