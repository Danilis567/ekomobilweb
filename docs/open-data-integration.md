# Official open-data integration

## Public sources

Portal: https://veri.kocaeli.bel.tr/
Public API base: https://kavisacikveri.kocaeli.bel.tr/api/public/OpenDataPublic

Read-only calls: GET /?Title=...&PageSize=100&IsActive=true, GET /{dataset-id}, GET /attachments/{attachment-id}/download. Only six configured public datasets are allowed: GTFS, smart stops, electronic display inventory, tram windows, tram stations and KOBİS. No authentication or private API is used. The portal does not grant localhost browser CORS access, so a same-origin Node bridge downloads and normalizes the public files.

## Components

- scripts/portal_download.cjs: public metadata discovery, bounded downloads, byte-size checks, atomic raw file publication, retries and incremental attachment reuse.
- scripts/portal_normalize.py: CSV/XLSX/JSON parsing, GTFS trip-pattern generation, SQLite timetable indexing and compressed snapshot creation.
- scripts/portal_query.py: read-only, parameterized SQLite queries for scheduled stop departures and direct journeys.
- scripts/portal_bridge.cjs: one refresh job at a time, immutable version directories, atomic active pointer, last-good-data retention.
- scripts/preview.cjs: loopback static preview and same-origin API.
- lib/src/portal_client.dart: polling, typed queries, compressed persistent cache and portal repository.
- lib/src/state.dart: validates a replacement repository before publishing it to widgets.

## Run

Install Flutter dependencies, Python 3 with scripts/requirements-portal.txt, and Node.js. Build Flutter web, then run node scripts/preview.cjs. PORT defaults to 8090. Set PORTAL_PYTHON if python is not on PATH. The first preparation can take several minutes because stop_times is approximately 100 MB. Later starts reuse unchanged attachments. Cache is under .portal-cache/ and is excluded from Git.

The bridge exposes GET /api/transit/status, /refresh, /snapshot, /stops/{id}/departures and /plan?from={id}&to={id}. Snapshot returns HTTP 202 during initial preparation. Refresh checks source metadata; it does not always redownload unchanged files.

For native builds configure --dart-define=TRANSIT_API_BASE_URL=https://YOUR-HOST/api/transit/. A physical phone cannot use the desktop's 127.0.0.1. A reachable HTTPS deployment is a separate step; the included server intentionally binds only to loopback. Ordinary Flutter hot-reload servers do not provide the bridge.

## Data contracts

GTFS IDs, trip direction, stop_sequence, shape_id and service calendar own route membership and order. Do not infer served stops from proximity to geometry. Unknown arrival/departure cells stay NULL and are not interpolated. Times greater than 24:00 are interpreted on the relevant previous service day. Istanbul UTC+3 is used. Pick-up and drop-off restrictions are respected. Calendar_dates is not published in the current source; exception-date processing is not implemented.

The portal version verified on 2026-11-06 contains 8,511 stops, 418 scheduled routes, 794 shapes and 2,442,563 stop-time rows. Test stop names are excluded. Smart stop and display files describe inventory, not live arrivals. Tram XLSX service windows remain separate where their names conflict with GTFS. Actual GTFS departures take precedence for supported patterns.

Planning searches direct and one same-stop-transfer journeys with initial departures in the next three hours; stop departures cover two hours. Multi-transfer search, vehicle GPS, real-time delays and guaranteed accessibility routing are not implemented. All displayed timetable estimates are marked scheduled, not live. Payment/card/NFC flows remain prototypes.

Dates are deliberately separate: lastUpdated is the dataset's declared data date, updatedAt is catalog editing, uploadedAt belongs to an attachment, fetchedAt is our successful fetch. Catalog editing does not prove fresher timetable content.

The client keeps a gzip/base64 snapshot in SharedPreferences (3.5 MB encoded cap); corrupt or oversized cache cannot replace a valid in-memory repository. It falls back to the bundled Ruti archive when no portal snapshot is available. That old archive lacks stop_times and must not be mistaken for the official portal's newer files. Timetable queries need the bridge even when static map/route metadata is cached.
## Place search and route calculation (2026-11-06)

Search is now a real forward geocoder, not a list of preselected stop-name aliases. `scripts/place_search.cjs` queries the configurable Photon API (`PHOTON_API_URL`, default public demo), using a Kocaeli bounding box and regional bias. Results carry actual OSM point coordinates. “Umuttepe” / “KOÜ” shorthand is expanded into a geographic search query; no campus stop IDs or fake POIs are injected. Arbitrary places/addresses use the same path. The demo server has no availability guarantee; production traffic should use a dedicated deployment/provider. See https://github.com/komoot/photon and docs/api-v1.md there.

The adapter queues requests at least 1.1 seconds apart, coalesces identical in-flight searches and keeps up to 100 public results in an in-memory 24-hour cache. It does not persist query text, log searches, or send device GPS coordinates upstream. Search begins after a 650 ms typing pause (3+ characters), and supports explicit submit/retry. Stale responses are discarded. Local stop/line search stays available if the geocoder is down. Attribution is displayed in the results.

A selected POI becomes `geo:latitude:longitude`; it is not immediately collapsed into one nearest stop. `scripts/routing_endpoints.cjs` considers up to 24 actual served GTFS stops within 1,100 m of each endpoint (400 m with “Daha az yürüyüş”). Route membership still comes exclusively from GTFS trip patterns. Geographic proximity is used only for the walk to/from those stops. Walk costs use distance × 1.25 detour factor / 1.25 m/s, are clearly labeled approximate and are not pedestrian network navigation. Gates, barriers, hills and accessibility are not verified.

`portal_query.py` checks the actual calendar, travel direction, stop order, boarding/alighting permissions and ability to reach the first departure after the access walk. It searches direct and one-transfer journeys: the change is at the exact same GTFS stop, at least 3 minutes later, with at most 60 minutes transfer wait. No fabricated reverse routes, straight-line vehicle routes or made-up times. Dominated transfers and duplicate route patterns are removed. The next 3 hours of initial departures are considered, bounded to a 5-hour journey horizon. Cross-service-day transfers and walking between different interchange stop IDs are not implemented; do not present this bounded solver as a citywide optimal multi-transfer engine.

Responses include the actual boarding/alighting stop IDs, each vehicle leg's line/shape, scheduled departure/arrival and approximate access/egress walking times. The UI shows the selected place name while keeping these actual stop details. The map draws each leg separately from its GTFS shape, clipped to the boarding/alighting section, without connecting separate legs by invented geometry. All estimates remain scheduled, not real-time.
