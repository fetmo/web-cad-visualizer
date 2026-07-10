# web-cad-visualizer — Technical Concept

A browser-based, CAD-like planning tool. It imports a parcel/site as metric coordinates
(optionally georeferenced), lets the user draw and edit buildings and interiors in 2D, adds a
third dimension (heights, roofs, openings, terrain), and renders an interactive 3D view. It runs
**stateless** — no backend, no database — and persists everything as a single JSON save file.

License: MIT · Code & public docs: English · Wiki: bilingual (EN/DE)

---

## 1. Goals & non-goals

**Goals**
- One integrated web app with three modes over a single model: **site** (2D site plan),
  **interior** (2D floor plan), **3d** (interactive rendering).
- Metric-correct, optionally georeferenced geometry; usable both with real coordinates and as a
  free local sketch.
- Sketch-tool ergonomics with light constraints (snapping, containment, anchoring) — not a full
  parametric CAD constraint solver.
- Mobile-first: touch + pinch on phone and tablet are primary, not an afterthought.
- Stateless: import → edit → export. State lives in a JSON save file and, optionally, in a
  shareable link.

**Non-goals (v1)**
- No CSG boolean wall cutting (openings are styled surface boxes, see §8.3).
- No backend, auth, or multi-user sync.
- No structural/energy calculation. This is a visualization and idea-development tool.

---

## 2. Core principles (invariants — never violate)

1. **Metric core.** All geometry is stored in meters. Pixels (2D) and Three.js units (3D) are
   view-only derivations. **1 Three.js unit = 1 meter.**
2. **World coordinates are the single source of truth.** Every edit mutates the model in
   metric world coordinates; screen-space edits are converted back via the inverse transform.
3. **CRS-agnostic, georeference optional.** The core needs only meters. A `Frame` may attach a CRS
   (e.g. `EPSG:25832`) and an origin; without it the model is a purely local sketch.
4. **Y points up in the model.** SVG/screen Y points down; the transform flips it. This is the
   single most common bug source — keep it isolated in one place.
5. **One model, many views.** `site`, `interior`, and `3d` all read the same `SceneModel`.
   The 3D scene is derived on the fly, never persisted as a parallel model.
6. **Every object is addressable.** Every feature, wall, opening and surface has a stable unique
   `id` and an optional user `label`.

---

## 3. Data model (`SceneModel`)

The whole application state serializes to one JSON object.

```ts
type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Coord = Vec2 | Vec3;              // optional third component = elevation (m)

interface Ring { coords: Coord[]; }     // closed: first == last

type FeatureKind =
  | 'parcel'        // site boundary
  | 'building'      // a built volume (footprint)
  | 'room'          // interior subdivision (child of a building)
  | 'surface'       // context ground surface: street, parking, green, sidewalk, paving
  | 'context'       // neighboring/context building (not analyzed, just placed)
  | 'terrain'       // ground / slope reference
  | 'annotation';   // text/marker

interface Feature {
  id: string;
  kind: FeatureKind;
  label?: string;
  rings: Ring[];                        // [0] outer, [1..] holes
  parentId?: string;                   // e.g. room -> building
  storey?: number;                     // for rooms / multi-level
  styleRef?: string;                   // key into StyleRegistry
  three?: BuildingDef | RoomDef3D | SurfaceDef;
  meta?: Record<string, unknown>;
}

// --- Walls & openings (walls are derived from building edges but carry stable ids) ---
interface Wall {
  id: string;                          // stable across edits (see §9.2)
  buildingId: string;
  label?: string;
  alias?: 'front' | 'back' | 'left' | 'right';  // derived from Frame, not authoritative
  openings: Opening[];
}

interface Opening {
  id: string;
  label?: string;
  kind: 'window' | 'door';
  u: number;                           // normalized position along wall [0..1]
  w: number; h: number; sill: number;  // meters
  styleRef?: string;                   // OpeningStyle key
}

// --- 3D definitions attached to features ---
interface BuildingDef {
  role: 'existing' | 'planned' | 'context';
  levels: number;
  eave: number;                        // eave height (m); default levels * 3.0
  ridge?: number;                      // ridge height (m) for pitched roofs
  roof: RoofDef;
  styleRef?: string;
}

interface RoofDef {
  kind: 'gable' | 'flat' | 'hip' | 'mono';   // v1: gable + flat
  ridgeAxis?: 'front' | 'long' | number;      // number = angle in degrees
  overhang?: number;
}

interface RoomDef3D { ceiling?: number; }     // else derived from building levels
interface SurfaceDef { thickness?: number; elevated?: boolean; }

// --- Frame: optional georeference + orientation for 3D ---
interface Frame {
  crs?: string;                        // e.g. 'EPSG:25832'; absent = local sketch
  originEN?: Coord;                    // world origin for local 3D frame
  frontEdgeRef?: { featureId: string; edgeIndex: number };  // "street" edge
  frontAngleDeg?: number;              // derived from frontEdgeRef; overridable
}

// --- Terrain ---
interface Terrain {
  mode: 'flat' | 'slope' | 'mesh';
  // flat: y = 0 everywhere
  // slope: plane through 3 points OR gradient + reference
  // mesh: TIN interpolated from vertex elevations of parcel/terrain features
  plane?: { p0: Vec3; p1: Vec3; p2: Vec3 };
  gradient?: { dir: Vec2; slope: number };
}

// --- Constraints (light) ---
interface Constraint {
  id: string;
  type: 'containment' | 'anchor';
  subjectId: string;
  containerId?: string;                // containment: subject must stay inside container ring
  anchors?: { refId: string; refEdge?: number; refPoint?: Vec2 }[]; // anchor: fixed to refs
}

// --- Variants (design studies), toggled in both 2D and 3D ---
interface VariantLayer {
  id: string; label: string; default: boolean;
  hidesFeatureIds?: string[];
  addFeatureIds?: string[];            // features that belong only to this variant
}

// --- Shared style registry (drives both 2D style and 3D material) ---
interface Style {
  id: string;
  fill?: string; stroke?: string; strokeWidth?: number;   // 2D
  color?: string; roughness?: number; metalness?: number; texture?: string; // 3D
}
interface OpeningStyle {
  id: string;
  // window: glassTint, frameColor, frameWidth, mullions (grid)
  // door: leafColor, handleSide ('left'|'right'), handleStyle ('knob'|'lever')
  props: Record<string, unknown>;
}

interface SceneModel {
  version: string;
  units: 'm';
  frame: Frame;
  terrain: Terrain;
  features: Feature[];
  walls: Wall[];
  constraints: Constraint[];
  variants: VariantLayer[];
  styles: Style[];
  openingStyles: OpeningStyle[];
}
```

Notes:
- **Elevation is optional.** 2D footprints use `Vec2`; when an import carries a third component or a
  `terrain` slope exists, base heights are sampled from terrain (§4.4).
- **Context surfaces and buildings may lie outside the parcel** — they are placed manually to give
  the site context (streets, parking, green areas, neighbors). They are not generated.

---

## 4. Coordinate systems & transforms

### 4.1 World → screen (2D), affine with Y-flip — invertible
Bounding box `minx,miny,maxx,maxy` over visible features; `S` = px per meter; `pad` in meters.
```
W = (w + 2*pad) * S ;  H = (h + 2*pad) * S
tx(x) = (x - minx + pad) * S
ty(y) = (maxy - y + pad) * S            // Y-flip: north up
// inverse (for edits drawn on screen):
x = px / S + minx - pad
y = maxy + pad - py / S
```

### 4.2 World → local 3D frame, rigid transform
Because the model is metric (and, when georeferenced, unambiguously oriented), the world→local
mapping is a pure rotation + translation — **no mirror/handedness guessing.**
```
local = R(-frontAngleDeg) · (worldXY - originEN)
[x, z] = local ;  y = height    // x = cross, z = depth (front at z≈0), y = up
```
Front edge is detected semi-automatically (parcel edge nearest the main building and most
perpendicular to the long axis) and is **user-overridable** (tap an edge → “set as front”).

### 4.3 CRS handling
Core is CRS-agnostic. `proj4` handles reprojection between the model CRS and export targets.
Presets offered in the UI (e.g. `EPSG:25832`, `EPSG:25833`, `local`). Import auto-detects from
GeoJSON CRS when present; otherwise the user picks a preset or “local”.

### 4.4 Elevation & terrain
- `flat`: everything at y=0.
- `slope`: a plane; base height at (x,z) = plane evaluation. Buildings sit on the sampled height.
- `mesh`: TIN from vertex elevations (when imports carry Z). Buildings sample their footprint
  centroid (or per-corner) for base height; a “cut/fill” pad can level the footprint.

---

## 5. Application architecture

```
             ┌────────────────── SceneModel (world meters) ──────────────────┐
             │                          store + undo/redo                     │
             └───────────────────────────────────────────────────────────────┘
                 ▲                         ▲                        ▲
        ┌────────┴─────────┐     ┌─────────┴────────┐     ┌─────────┴────────┐
        │  site (2D SVG)   │     │ interior (2D SVG)│     │   3d (Three.js)  │
        │ Stage 1 editor   │     │  Stage 2 editor  │     │  Stage 3 viewer  │
        └──────────────────┘     └──────────────────┘     └──────────────────┘
   Split view: any 2D mode beside the 3D viewport; 2D edits update 3D live.
```

Module layout:
```
src/
  core/
    model.ts          SceneModel types + factory + invariants
    transform.ts      makeTransform(bbox,S,pad) -> {tx,ty,inverse,W,H}; worldToLocal3D
    geometry.ts       shoelaceArea, centroid, longAxis, pointInPolygon, offset, boundaryProfile
    crs.ts            proj4 wrappers, presets, detect/reproject
    constraints.ts    enforce(containment|anchor) during drag; snap()
    ids.ts            stable id/label helpers
  parse/
    import.ts         WKT/GeoJSON -> SceneModel; CRS detect; elevation ingest
  render2d/           SVG rendering + editing (site, interior)
  render3d/           Three.js scene builder (primitives, roofs, openings, terrain, env)
  export/
    geojson.ts dxf.ts gltf.ts png.ts html.ts sharelink.ts save.ts
  ui/                 toolbar, panels, mode switch, layer/variant toggles, inspector
  app/                composition, split view, state, undo/redo
```

State & persistence:
- Single store (e.g. Zustand/useReducer) holding `SceneModel`; transforms are `useMemo` derivations.
- **Undo/redo** as a command/patch stack over the model.
- **Save/load**: full `SceneModel` ⇄ JSON file.
- **Share link**: `deflate(JSON) → base64url` in the URL fragment (`#d=...`) for small models;
  fall back to file for large ones.

---

## 6. Stage 1 — 2D site plan editor

- Import parcel + buildings (WKT/GeoJSON, metric or georeferenced) → typed `Feature`s.
- Draw/edit buildings: polygon tool, rectangle tool (optionally aligned to a chosen parcel edge),
  vertex drag, edge move, insert/delete vertex.
- **Context objects:** draw `surface` (street/parking/green/sidewalk/paving) and `context`
  buildings, including outside the parcel.
- **Snapping:** to parcel boundary, existing corners, grid (configurable, e.g. 0.25 m).
- **Constraints (light):** containment (a `planned` building/extension must stay within the
  parcel), anchoring (a gate fixed to a boundary edge *and* an object point). Enforced live by
  clamping the drag to the feasible set.
- **Live metrics:** edge lengths (meters), footprint area (shoelace), built area, GRZ-style ratio
  (built / parcel), remaining area.
- Set the **front edge** here (feeds the 3D frame).

Acceptance: a drawn building exports as GeoJSON and overlays correctly in QGIS; edge lengths update
in real time while dragging; containment prevents leaving the parcel.

---

## 7. Stage 2 — 2D interior floor plan

- Switch to `interior` on a selected building: isolate its footprint, zoom to it (same transform,
  new bbox).
- **Inner contour** = footprint offset inward by wall thickness (default 0.24 m outer wall).
- **Rooms:** draw partition walls / rectangles → `room` features (`parentId` = building). Snapping
  to inner walls and grid.
- Per-room area; sum vs. usable area check. Multiple **storeys** via `storey`.
- Containment: a room may not cross the exterior wall.

Acceptance: rooms produce plausible areas (sum ≤ inner area); switching back to `site` shows the
building correctly placed in the parcel.

---

## 8. Stage 3 — 3D visualization

Derives a Three.js scene from `SceneModel` on entering `3d`. Modern Three.js (r160+, ES modules,
official `OrbitControls` with touch/pinch).

### 8.1 Reused primitives (proven pattern, generalized)
```
extrudeFootprint(ringXZ, y0, y1, material)   // Shape in (x,-z), extrude=depth, rotation.x=-PI/2
groundShape(ringXZ, material, y)             // ShapeGeometry, rotation.x=+PI/2, DoubleSide
gableRoof(FL,FR,BL,BR, eaveY, ridgeY, mat)   // 6-vertex BufferGeometry, DoubleSide
flatRoof(...)                                // v1; hip/mono later
placeOpenings(wall{a,b,normalOut}, openings) // styled boxes just outside the wall
addTree / addHedge / addPaving / addGate
makeLabelSprite(text, style)                 // canvas texture sprite, always faces camera
setupEnvironment(scene) / fitShadowCamera(sun, bbox)
```

### 8.2 Interior walls in 3D (new synergy)
Stage-2 rooms become extruded interior walls (`extrudeFootprint` on room edges, height = storey
height). The interior floor-plan idea from Stage 2 becomes a walkable interior. (3D emphasis is the
exterior; interior walls are available but not the primary focus.)

### 8.3 Openings as styled boxes (no CSG in v1)
- **Window:** glass-tinted panel (slightly blue by default) + frame (definable color and width) +
  optional mullions/grid. Rendered as thin boxes sitting just proud of the wall.
- **Door:** leaf in a definable color + handle (definable side and knob/lever style).
- Openings carry ids + labels; styling comes from `OpeningStyle`.

### 8.4 Terrain, context, environment
- Terrain per §4.4 (flat/slope/mesh); buildings sit on sampled height.
- Context surfaces (streets, parking, green, sidewalk) render as `groundShape` with their style.
- Context buildings render as simple extrusions (`role:'context'`).
- Sun slider drives a directional light; shadow camera fit to the site bbox
  (`mapSize 2048`, `bias ≈ -0.0004`).

Acceptance: switching to `3d` builds correct volumes with front at z≈0; openings appear at the
right wall positions; sloped terrain places buildings at correct base heights.

---

## 9. The bridge (how Stage 1+2 feed Stage 3)

1. **Frame lives on the model** (`SceneModel.frame`): CRS, origin, front edge. Set in 2D, read in 3D.
2. **Stable wall ids.** Each building edge maps to a `Wall` with a UUID assigned on creation.
   On vertex insert/split, new edges get new ids and openings re-anchor to the nearest resulting
   wall by `u`. `front/back/left/right` are **derived aliases** from the frame, never the identity.
3. **Height derivation.** `eave ≈ levels × 3.0 m` (default storey height 3.0), overridable per
   building; `ridge` set for pitched roofs.
4. **One toggle system.** `VariantLayer`s drive visibility in both 2D and 3D.
5. **One style registry.** `Style`/`OpeningStyle` drive 2D appearance and 3D material consistently.
6. **Round-trip export.** GeoJSON/DXF from 2D, GLTF/PNG from 3D, full JSON save from the model —
   all from the same `SceneModel`. 3D-only fields are optional so 2D export never breaks.

---

## 10. Import / export / share

| Direction | Formats |
|---|---|
| Import | WKT, GeoJSON (with/without CRS), coordinate list; optional Z for elevation |
| Save/Load | full `SceneModel` JSON (canonical) |
| Export 2D | GeoJSON, DXF (layers: PARCEL / BUILDING / ROOM / SURFACE / DIMENSION) |
| Export 3D | GLTF, PNG (headless render), self-contained HTML viewer |
| Share | URL with deflate+base64url of the model in the fragment |

---

## 11. Constraints & snapping (light system)

- **Snapping targets:** grid, parcel boundary, feature corners/edges, reference points.
- **Containment constraint:** subject ring must remain inside a container ring (parcel for
  extensions; building interior for rooms). Drag is clamped to the feasible region.
- **Anchor constraint:** a feature/point fixed to one or more references (a boundary edge and an
  object point). Anchored points don’t move when unrelated edits happen; moving a reference moves
  the anchored point.
- Not a general constraint solver — just containment + anchoring + snapping, evaluated during
  interaction.

---

## 12. Critical implementation details (guardrails)

- **Three axis mapping:** `ExtrudeGeometry` extrudes along +Z of the shape → build the shape in
  `(x, -z)`, then `rotation.x = -PI/2`. `ShapeGeometry` lies in XY → `rotation.x = +PI/2`, normal
  points down → use **`DoubleSide`**. Roofs as their own `BufferGeometry`, **`DoubleSide`** to avoid
  winding issues.
- **Y-flip** lives only in `transform.ts`. Test it explicitly.
- **Mobile-first:** touch + pinch as primary input; `touch-action: none` on canvases; hit targets
  sized for fingers; test on phone and tablet each milestone.
- **Modern Three.js:** r160+, ES modules, official `OrbitControls`. (An earlier draft used r128 +
  a hand-rolled controller — do not carry that over; verify axis mappings once against the modern
  API.)
- **Stateless:** no network calls required to run; everything works from a local file.

---

## 13. Tech stack & repo structure

**Stack:** React + Vite + TypeScript · 2D as native SVG · Three.js (r160+) · turf.js + custom
geometry utils · proj4 (CRS) · zod (schema validation) · pako (deflate for share links) ·
optional headless render for PNG.

```
web-cad-visualizer/
├─ CLAUDE.md                 # project memory / working agreement (created at init)
├─ README.md                 # EN; quickstart + concept link
├─ LICENSE                   # MIT
├─ package.json
├─ src/                      # see §5
├─ examples/sample-site/     # fictional reference dataset (no real coordinates)
├─ test/                     # geometry/transform/constraint tests
└─ docs/                     # design docs; wiki source (EN, DE mirror)
```

---

## 14. Milestones (each with a definition of done)

- **M0 — Scaffold & model.** Repo, tooling, CI, `CLAUDE.md`, `SceneModel` types + zod schema +
  factory. DoD: `npm run dev` boots an empty canvas; schema round-trips the fictional sample.
- **M1 — 2D core.** Import (WKT/GeoJSON + CRS), transform (+ inverse, tested), site rendering,
  save/load JSON. DoD: sample imports, renders to scale, exports GeoJSON matching input.
- **M2 — 2D editor.** Draw/edit buildings + context surfaces, snapping, containment, live metrics,
  undo/redo. DoD: draw a building constrained to the parcel; metrics update live; undo works.
- **M3 — Interior.** Interior mode, wall offset, rooms, storeys, per-room area. DoD: rooms stay
  inside exterior walls; areas correct; round-trip to site.
- **M4 — 3D core.** worldToLocal3D + front detection, extrusions, gable/flat roofs, terrain
  flat/slope, orbit + environment, split view. DoD: front at z≈0, right-handed; buildings sit on
  sloped terrain.
- **M5 — Openings & context 3D.** Stable walls, styled window/door boxes, interior walls from
  rooms, context buildings/surfaces, labels, sun/shadow. DoD: openings placed correctly with styles.
- **M6 — Export & share.** DXF, GLTF, PNG, self-contained HTML, share link; variants + style
  registry unified across 2D/3D. DoD: all export targets produce valid files from the sample.
- **M7 — Polish.** Mobile passes on phone + tablet, view presets, accessibility, docs/wiki.

---

## 15. Open questions / future

Additional roof types (hip/mono) as enums; GFA/BGF from `levels × footprintArea`; multi-parcel
context import; sun-path/shadow studies via the existing sun slider; optional CSG openings behind a
flag; a proper TIN editor for terrain.
