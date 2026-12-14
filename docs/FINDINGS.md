# Step 0 — NASA Eyes verification findings

Tested 2026-12-12 against the live app (`https://eyes.nasa.gov/apps/solar-system/`), embedded in an iframe from `localhost` (see `spike/index.html`) and opened directly in a tab, plus a read of the app's own bundle (`app.js`, 1.77 MB).

## Summary

| Assumption | Result |
|---|---|
| Eyes can be iframed from another origin | **Confirmed.** No `X-Frame-Options`, no CSP `frame-ancestors`, no frame-busting. NASA publishes iframe snippets itself. |
| Hash-only `src` change transitions in place | **Confirmed.** Camera flies to the new target; no reload, no loading screen. (Chromium still fires the iframe `load` event, so it can't be used to detect reloads.) |
| `iframe.contentWindow.location.replace(url)` | **Works** cross-origin and also transitions in place. No advantage over setting `src`. |
| `contentWindow.location.hash = …`, reading `location.href` | **Blocked** (SecurityError). We cannot read the scene state. |
| JavaScript / postMessage API | **None.** `app.js` registers no `message` listener. Control is one-way via the URL. |
| `time`, `rate` params | **Work**, both on load and on hash-only changes. |
| Time range ~1949–2049 | **Confirmed:** clamped to 1949-12-31 … 2049-12-30. Spacecraft add their own coverage clamp (Voyager 1 in 1960 → its 1977 launch). |
| `rate` values | Any **integer** in ±94,608,000 (±3 years/s) works, negatives rewind. Fractions become 0; larger values are rejected and reset to 1. |
| `embed=true` | **Not a real config in the current bundle.** It adds a blurred "View 3D" click-to-start overlay. Without it there is no gate. |
| `locked=true` | Works ("Allow Navigation" off). |
| `menu=false`, `search=false`, `featured=false` | Work. |
| `logo=false` | Only takes effect together with `embed=true`. We keep the NASA logo (also serves as attribution). |
| `interactPrompt=false` | No visible effect. |
| `layerConstellations=show` | Accepted (documented in the bundle's layer list). |
| Flags applied on hash change | **No.** Display flags are read once on full load. Toggling `locked` needs an iframe reload (~5–10 s). |

## Gotchas that shaped the design

1. **Moon shortcuts drop the time.** `#/moon?time=…` reroutes to `#/earth/moons/moon` and discards `time`. Always use the canonical `#/<parent>/moons/<id>` path — `targets.json` stores it per target as `path`.
2. **Unknown IDs are silently ignored** — Eyes reverts the hash. Our server validates every target against the catalog, so this never reaches the iframe.
3. **Omitting `time` means "now / live"** for planets and spacecraft. "Go back" and "speed it up" therefore need the app to remember the last scene it set; the client sends it with each chat request.
4. Other route kinds exist (`#/story/<id>`, `#/<id>/compare?id=…`, `#/<id>/distance?to=…`, `…/events/<id>`). v1 uses targets and stories only.

## Extra flags found in the bundle's embed builder

`detailPanel`, `shareButton`, `collapseSettingsOptions`, `hideFullScreenToggle`, `collapseTimeControls`, `timeControls`, `hideExternalLinks`, `lighting` (`flood|natural|shadow`), `hd` (default off), `surfaceMapTiling` (default off), kiosk params (`maxSessionTime`, `maxInactivityTime`, `forceRestart`). We send `menu/search/featured/shareButton=false`, `hideExternalLinks=true`, `collapseSettingsOptions=true`, and leave `hd`/`surfaceMapTiling` at their (off) defaults for performance.

## Target catalog

`shared/targets.json` — 111 targets curated from the 845 entities in `app.js`, **each path checked live** in the app (one, comet NEOWISE `c_2020_f3`, was in the entity table but its route is rejected, so it was removed). Notable ID corrections: Perseverance is `sc_mars_2020`, Curiosity `sc_mars_science_laboratory`, Hubble `sc_hubble_space_telescope`, Pluto `134340_pluto`. Includes 6 stories: Voyager Grand Tour, Voyager 1 light-day, 2024 total eclipse, annular eclipse, Enceladus discovery, Parker Solar Probe perihelion.

## Other Eyes apps (not integrated)

Same hash routing with `time`/`rate`:
- Earth: `/apps/earth/#/satellites/iss?rate=1`, `#/vital-signs/…`
- Asteroids: `/apps/asteroids/#/16_psyche`, `#/missions/sc_dart?time=…`, `#/watch/`
- Exoplanets: `/apps/exo/#/planet/55_Cnc_e`

Not tested for `embed`/flags. Deferred.
