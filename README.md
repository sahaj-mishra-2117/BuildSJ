# Build SJ

BuildSJ is an emergency preparedness website made in partnership w/ the San Jose D10 Office for the local community. Our aim is to make sure residents are informed and ready for emergencies **before** they happen. 

Below is a technical overview of the app (made w/ AI tools) 

------------------------------------------------------------------------------------------------------------------------------------
## Features

- Interactive map of wildfire hazard zones and selected District 10 neighborhoods.
- An optional home marker on the map, saved locally in the current browser after confirmation.
- Evacuation guidance and links to emergency resources.
- Categorized preparation checklist with account-synced answers, neighborhood participation totals, and saved address support.
- Email/password and Google/Microsoft sign-in using Supabase.
- Responsive pages for desktop and mobile.

### Authentication setup

Authentication and profile data use the Supabase project configured in `docs/supabase-client.js`. For a different Supabase project, update that file with its project URL and publishable key. Configure the Supabase Auth site URL and allowed redirect URLs for both local development and the deployed site. Enable Google and Azure (Microsoft) as auth providers in Supabase if those sign-in options are needed. For Microsoft sign-in, configure the Azure app's redirect URI using the callback URL shown by Supabase and provide the app credentials in the Supabase Azure provider settings.

Never put a Supabase service-role key in the browser client.

### Profile pictures

The account menu stores uploaded pictures in Supabase Storage and saves their URL in the signed-in user's Auth metadata. Apply `supabase/migrations/20261127053000_create_profile_avatar_storage.sql` to the Supabase project (for an existing deployment, run it in the SQL Editor). It creates the **public** `avatars` bucket with a 5 MB limit and PNG, JPEG, and WebP support. Avatar images are publicly readable; upload, replace, and delete access is limited to the signed-in user's folder.

### Checklist sync and neighborhood totals

Apply the migrations in `supabase/migrations/` to the configured Supabase project, in filename order, before deploying the checklist changes. You can run them in the Supabase SQL Editor. They add per-account checklist answers, ensure every profile stores all 25 answer keys (missing answers default to `false`), recalculate profile totals, and add a count-only function for neighborhood participation.

Checklist answers sync for signed-in accounts. Neighborhood totals count accounts with at least one completed item; areas with fewer than five participating accounts are omitted. The count function returns only neighborhood names and totals, not profile details.

The map has separate Before and After layers for comparison: the previous 48 tracked zones and all 70 neighborhood-area outlines in the official District 10 Google My Maps layer. Checklist progress shading and address assignment remain limited to the existing 48 tracked areas; the added outlines are reference-only. Progress data returns only the aggregated percentage and omits areas with fewer than five profiles.

On the first sign-in after the migration, an existing browser-local checklist is copied into the account. Older progress totals cannot reveal which individual items were checked, so the backfill preserves the old completed-task count when individual answers are unavailable; that first sync must happen on the browser holding the previous checklist.

## Generate or refresh the map

The generated map is `docs/map.html`. To rebuild it from the checked-in GeoJSON data, install the Python packages and run the map script from the repository root:

```powershell
py -m pip install folium requests
py .\map.py
```

To download an updated wildfire hazard-zone snapshot before rebuilding the map:

```powershell
py .\fetch_fire_zones.py
py .\map.py
```

The broad neighborhood boundaries are read from `docs/neighborhoods.geojson`. Address assignment uses the existing 48 areas in `docs/specific_neighborhoods.geojson`. The map's Before layer uses those 48 polygons; the After layer displays the official map's 70 polygons from `docs/official_neighborhood_zones.geojson`.

To refresh the official neighborhood-area snapshot before rebuilding the map:

```powershell
py .\fetch_d10_neighborhood_zones.py
py .\map.py
```

The fetch script includes the official map's `Neighborhoods` and `Neighborhoods - Overlapping ones` layers, but not its separate District 10 outline. It does not change the address lookup or saved neighborhood assignments.

## Address lookup data

The address search box and the preferred-address field read `docs/addresses.json`, a compact index of roughly 123,000 District 10 address points. Each point carries its neighborhood, CalFire hazard zone, and ZIP code, so suggestions and map clicks are answered in the browser without a geocoding service.

The raw OpenStreetMap pull lives in `data/`, which is gitignored. To refresh the index:

```powershell
py .\fetch_address.py
py .\build_address_index.py
```

`build_address_index.py` drops addresses tagged as Campbell or Los Gatos (the source bounding box reaches past District 10), writes `docs/addresses.json`, and reports the point count, area totals, and file size. Do not edit `docs/addresses.json` by hand. Rebuild the map after refreshing hazard zones; its search box uses the same index.

## Deploy

The project is configured for Vercel with `vercel.json`. The site root is rewritten to `docs/home.html`, and other paths are served from `docs/`. Configure the Supabase redirect URLs for the deployed domain before enabling sign-in there.

## Project layout

- `docs/` — website pages, styles, browser scripts, generated address index, GeoJSON data, and generated map.
- `docs/address-lookup.js` — in-browser address suggestions, nearest-address lookup, and the map's geocoder provider.
- `build_address_index.py` — builds `docs/addresses.json` from the raw address pull.
- `map.py` — builds the interactive map.
- `fetch_address.py` — downloads the raw District 10 address pull into `data/`.
- `fetch_fire_zones.py` — downloads a wildfire hazard-zone data snapshot.
- `fetch_neighborhoods.py` — loads and filters the checked-in neighborhood GeoJSON.
- `vercel.json` — deployment routing.
