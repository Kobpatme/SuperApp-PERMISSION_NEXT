# NetworkMap Leaflet zoom — measurement handoff

Do not interpret this as QA approval; Joy decides acceptance. Source: `before-measure.json`, `after-measure.json`, and independent Playwright run `verify-zoom.mjs` → `verify-zoom.json` against the existing dev server (HTTP 200 on both routes). Images `before-*` and `after-*` cover both routes and both viewports.

| Route | Viewport | Before (in/out) | After (in/out) | Filter/control intersection | Toolbar intersection | Overflow X |
|---|---|---|---|---:|---:|---:|
| /site-facility | 1440×900 | 30×30 / 30×30 | 44×44 / 44×44 | 0 px² | 0 px² | 0 px |
| /permission-out | 1440×900 | 30×30 / 30×30 | 44×44 / 44×44 | 0 px² | 0 px² | 0 px |
| /site-facility | 390×844 | 30×30 / 30×30 | 44×44 / 44×44 | **4277 px²** | 0 px² | 0 px |
| /permission-out | 390×844 | 30×30 / 30×30 | 44×44 / 44×44 | **4277 px²** | 0 px² | 0 px |

Both controls have identical dimensions and remain adjacent vertically, zoom-in first. The control is entirely inside the map on every case. Desktop zoom clicks measured via `map.getZoom()` from the live NetworkMap ref: 6 → 7 → 6 on both routes. `scrollWheelZoom.enabled()` is false in all four cases. At zoom 0, zoom-out has `leaflet-disabled`; at zoom 19, zoom-in has `leaflet-disabled`; both remain 44×44. Focus-visible computed outline was `rgb(36, 79, 184) solid 3px` with 2px offset in three cases; one desktop site-facility read was transiently unfocused after a rerender (no outline at that instant).

**Defect requiring Joy's decision:** On 390×844, `.ui-map-filter-card` is (33, 424.78, 324×510.14) while `.leaflet-control-zoom` is (32, 423.78, 48×92); their measured intersection is 4277 px². Playwright cannot click either zoom button normally because the card covers it. This overlap existed before the CSS size change (the before screenshot and `before-measure.json` show the card spanning the same map corner), but AC3/AC4 remain unmet. Moving the zoom control or the filter card would change the approved top-left placement/layout and cannot be made robust within the authorized touch-target CSS-only scope; no `!important` workaround was added.

CSS quality and typecheck each exited 0 in this run. `git diff --name-only` is not restricted to this card's paths because pre-existing concurrent MapLibre evidence files are modified in the shared working tree. Those files were not changed by this task and were not reverted. The task CSS change is confined to `src/styles/ui.css`; evidence for this task is confined to this directory.
