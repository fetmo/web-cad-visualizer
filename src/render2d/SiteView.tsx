/**
 * Site mode (CONCEPT.md §6) — 2D SVG rendering + editing.
 *
 * A view over the store: it reads world meters and derives pixels via the single
 * `transform.ts` mapping (CLAUDE.md #2, #3). Every edit converts the pointer's
 * screen position to world coordinates through `transform.inverse` FIRST, then
 * snaps (grid/corner) and clamps (containment) in world space, and commits to the
 * store — pixels are never written back to the model. Touch + pinch pan/zoom and
 * finger-sized handles keep it mobile-first (CLAUDE.md #8).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent } from 'react';
import type { Coord, Feature, SceneModel, Style } from '../core/model.ts';
import { makeTransform } from '../core/transform.ts';
import type { Transform } from '../core/transform.ts';
import { bboxOfFeatures, edgeLengths } from '../core/geometry.ts';
import { computeSiteMetrics } from '../core/metrics.ts';
import { clampInside, snapPoint } from '../core/constraints.ts';
import { makeFeature, rectangleRing } from '../core/edit.ts';
import { useSceneStore } from '../app/store.ts';

const BASE_SCALE = 12; // px per meter (base; the SVG then fits to its container)
const PAD_M = 3; // world padding, meters
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 12;
// Two distinct grids: a fine snap lattice (CONCEPT.md §6, "e.g. 0.25 m") and a
// coarser reference grid drawn on the canvas. They are intentionally different —
// snapping is finer than the visible reference — so keep them named together.
const GRID_SNAP_M = 0.25; // fine snap lattice, meters
const GRID_MAJOR_M = 5; // visible reference grid spacing, meters
const SNAP_PX = 14; // snap radius, display pixels
const HANDLE_PX = 9; // vertex handle radius, display pixels

type Tool = 'select' | 'rect-building' | 'rect-surface';

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Fit {
  rect: DOMRect;
  scale: number;
  offX: number;
  offY: number;
}

function styleOf(
  model: SceneModel,
  ref: string | undefined,
): Style | undefined {
  return ref ? model.styles.find((s) => s.id === ref) : undefined;
}

function ringPoints(coords: Coord[], t: Transform): string {
  return coords
    .map((c) => {
      const [px, py] = t.toPixel(c);
      return `${px.toFixed(2)},${py.toFixed(2)}`;
    })
    .join(' ');
}

export function SiteView(): JSX.Element {
  const scene = useSceneStore((s) => s.scene);
  const bbox = useMemo(() => bboxOfFeatures(scene.features), [scene.features]);
  // Pad the transform bbox generously so newly-drawn geometry near the edges
  // still has canvas around it.
  const transform = useMemo(() => {
    if (!bbox) return null;
    return makeTransform(bbox, BASE_SCALE, PAD_M);
  }, [bbox]);

  if (!bbox || !transform) return <EmptyCanvas />;
  return <SiteEditor scene={scene} transform={transform} />;
}

function EmptyCanvas(): JSX.Element {
  return (
    <svg
      className="cad-canvas"
      width="100%"
      height="100%"
      role="img"
      aria-label="Empty site canvas"
      style={{ display: 'block', background: '#15181c' }}
    >
      <text x="50%" y="50%" textAnchor="middle" fill="#4a5058" fontSize="14">
        Empty canvas — import or load a site
      </text>
    </svg>
  );
}

function SiteEditor({
  scene,
  transform,
}: {
  scene: SceneModel;
  transform: Transform;
}): JSX.Element {
  const store = useSceneStore();
  const { W, H } = transform;
  const [view, setView] = useState<ViewBox>({ x: 0, y: 0, w: W, h: H });
  const [tool, setTool] = useState<Tool>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ start: Coord; end: Coord } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number } | null>(null);
  const dragVertex = useRef<{ ringIndex: number; vertexIndex: number } | null>(
    null,
  );
  const moved = useRef(false);
  // Feature under the pointer at press time (for click-to-select on release).
  const pendingSelect = useRef<string | null>(null);

  const parcel = useMemo(
    () => scene.features.find((f) => f.kind === 'parcel'),
    [scene.features],
  );

  // The initial view is fitted once (via the useState initializer). We do NOT
  // auto-refit on bbox changes: that would snap the viewport back to full extent
  // mid-edit and discard the user's pan/zoom. Refitting is an explicit action
  // (the "Fit" button) — see fitView below.
  const fitView = (): void => setView({ x: 0, y: 0, w: W, h: H });

  // Keyboard: undo/redo, delete, escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Don't hijack keys while the user is typing in an editable element.
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.isContentEditable)
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
      } else if (e.key === 'Escape') {
        setSelectedId(null);
        setDraft(null);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedId &&
        !isParcel(selectedId, scene)
      ) {
        e.preventDefault();
        store.deleteFeature(selectedId);
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, selectedId, scene]);

  const fit = (): Fit | null => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const scale = Math.min(rect.width / view.w, rect.height / view.h);
    return {
      rect,
      scale,
      offX: (rect.width - view.w * scale) / 2,
      offY: (rect.height - view.h * scale) / 2,
    };
  };

  const clientToWorld = (cx: number, cy: number): [number, number] | null => {
    const f = fit();
    if (!f) return null;
    const canvasX = view.x + (cx - f.rect.left - f.offX) / f.scale;
    const canvasY = view.y + (cy - f.rect.top - f.offY) / f.scale;
    return transform.inverse(canvasX, canvasY);
  };

  /** Snap + (for buildings) containment, all in world space. */
  const resolveWorld = (
    world: Coord,
    kind: Feature['kind'],
    excludeId?: string,
  ): [number, number] => {
    const f = fit();
    const metersPerDisplayPx = f
      ? 1 / (transform.S * f.scale)
      : 1 / transform.S;
    const tolerance = SNAP_PX * metersPerDisplayPx;
    const corners: Coord[] = [];
    for (const feat of scene.features) {
      if (feat.id === excludeId) continue;
      const ring = feat.rings[0];
      if (ring) for (const c of ring.coords) corners.push(c);
    }
    const snapped = snapPoint(world, {
      corners,
      grid: GRID_SNAP_M,
      tolerance,
    });
    if (kind === 'building' && parcel?.rings[0]) {
      return clampInside(snapped.point, parcel.rings[0]);
    }
    return snapped.point;
  };

  const zoomAt = (factor: number, cx: number, cy: number): void => {
    setView((v) => {
      const current = W / v.w;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current * factor));
      const nw = W / next;
      const nh = H / next;
      // Keep the canvas point under the cursor fixed.
      const cf = svgRef.current?.getBoundingClientRect();
      if (!cf) return { x: v.x, y: v.y, w: nw, h: nh };
      const scale = Math.min(cf.width / v.w, cf.height / v.h);
      const offX = (cf.width - v.w * scale) / 2;
      const offY = (cf.height - v.h * scale) / 2;
      const canvasX = v.x + (cx - cf.left - offX) / scale;
      const canvasY = v.y + (cy - cf.top - offY) / scale;
      const rx = (canvasX - v.x) / v.w;
      const ry = (canvasY - v.y) / v.h;
      return { x: canvasX - rx * nw, y: canvasY - ry * nh, w: nw, h: nh };
    });
  };

  const onWheel = (e: WheelEvent<SVGSVGElement>): void => {
    zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY);
  };

  const drawKind = (): Feature['kind'] =>
    tool === 'rect-surface' ? 'surface' : 'building';

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>): void => {
    svgRef.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current = false;
    // Record which feature (if any) is under the pointer. Selection is applied
    // on release if the gesture was a tap, not a drag/pan. We can't rely on the
    // DOM `click` event: capturing the pointer retargets it to the <svg>.
    const target = e.target;
    pendingSelect.current =
      tool === 'select' && target instanceof Element
        ? target.getAttribute('data-feature-id')
        : null;

    if (tool !== 'select' && pointers.current.size === 1) {
      const world = clientToWorld(e.clientX, e.clientY);
      if (world) {
        const p = resolveWorld(world, drawKind());
        setDraft({ start: p, end: p });
      }
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (!pointers.current.has(e.pointerId)) return;
    const prev = pointers.current.get(e.pointerId)!;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (Math.hypot(e.clientX - prev.x, e.clientY - prev.y) > 2) {
      moved.current = true;
    }
    const pts = [...pointers.current.values()];

    // Pinch zoom (any tool).
    if (pts.length >= 2) {
      const [a, b] = pts as [
        { x: number; y: number },
        { x: number; y: number },
      ];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) {
        const factor = dist / pinch.current.dist || 1;
        zoomAt(factor, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      pinch.current = { dist };
      return;
    }

    // Draft rectangle in a draw tool.
    if (draft && tool !== 'select') {
      const world = clientToWorld(e.clientX, e.clientY);
      if (world)
        setDraft((d) =>
          d ? { ...d, end: resolveWorld(world, drawKind()) } : d,
        );
      return;
    }

    // Vertex drag in select mode (coalesced into one undo step).
    if (dragVertex.current && selectedId) {
      const world = clientToWorld(e.clientX, e.clientY);
      if (world) {
        const feat = scene.features.find((f) => f.id === selectedId);
        const p = resolveWorld(world, feat?.kind ?? 'building', selectedId);
        store.liveMoveVertex(
          selectedId,
          dragVertex.current.ringIndex,
          dragVertex.current.vertexIndex,
          p,
        );
      }
      return;
    }

    // Otherwise pan (select mode, single pointer).
    if (tool === 'select') {
      const f = fit();
      if (!f) return;
      const dx = (e.clientX - prev.x) / f.scale;
      const dy = (e.clientY - prev.y) / f.scale;
      setView((v) => ({ ...v, x: v.x - dx, y: v.y - dy }));
    }
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>): void => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;

    // Commit a drawn rectangle.
    if (draft && tool !== 'select') {
      const { start, end } = draft;
      const area = Math.abs((end[0] - start[0]) * (end[1] - start[1]));
      if (area > 0.5) {
        const kind = drawKind();
        const feature = makeFeature(kind, rectangleRing(start, end), {
          label: kind === 'surface' ? 'Surface' : 'Building',
        });
        store.addFeature(feature);
        setSelectedId(feature.id);
      }
      setDraft(null);
      setTool('select');
    }
    const wasVertexDrag = dragVertex.current !== null;
    if (dragVertex.current) {
      store.endTransientEdit(); // one undo entry for the whole drag
      dragVertex.current = null;
    }

    // Tap (no drag) in select mode → select the feature under the press, or
    // deselect when tapping empty canvas. Skips vertex taps (keep selection).
    if (tool === 'select' && !moved.current && !wasVertexDrag) {
      setSelectedId(pendingSelect.current);
    }
    pendingSelect.current = null;
  };

  const startVertexDrag = (
    e: ReactPointerEvent<SVGCircleElement>,
    ringIndex: number,
    vertexIndex: number,
  ): void => {
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pendingSelect.current = null; // a handle tap must not change selection
    moved.current = false;
    dragVertex.current = { ringIndex, vertexIndex };
    store.beginTransientEdit();
  };

  const metrics = useMemo(() => computeSiteMetrics(scene), [scene]);
  const handleWorldR = useMemo(() => {
    const f = fit();
    const metersPerDisplayPx = f
      ? 1 / (transform.S * f.scale)
      : 1 / transform.S;
    return HANDLE_PX * metersPerDisplayPx * transform.S; // in canvas px
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transform, view]);

  return (
    <div style={{ position: 'relative', height: '100%', width: '100%' }}>
      <svg
        ref={svgRef}
        className="cad-canvas"
        width="100%"
        height="100%"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Site plan editor"
        style={{
          display: 'block',
          background: '#15181c',
          touchAction: 'none',
          cursor: tool === 'select' ? 'default' : 'crosshair',
        }}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <GridLayer transform={transform} />
        {scene.features.map((f) => (
          <FeatureShape
            key={f.id}
            feature={f}
            scene={scene}
            transform={transform}
            selected={f.id === selectedId}
            selectable={tool === 'select'}
          />
        ))}
        {selectedId &&
          (() => {
            const f = scene.features.find((x) => x.id === selectedId);
            const ring = f?.rings[0];
            if (!ring) return null;
            return ring.coords.slice(0, -1).map((c, i) => {
              const [px, py] = transform.toPixel(c);
              return (
                <circle
                  key={`h-${i}`}
                  cx={px}
                  cy={py}
                  r={handleWorldR}
                  fill="#4a90d9"
                  stroke="#fff"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                  style={{ cursor: 'grab' }}
                  onPointerDown={(e) => startVertexDrag(e, 0, i)}
                />
              );
            });
          })()}
        {draft && (
          <polygon
            points={ringPoints(
              rectangleRing(draft.start, draft.end).coords,
              transform,
            )}
            fill="#4a90d933"
            stroke="#4a90d9"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      <Toolbar
        tool={tool}
        setTool={setTool}
        canUndo={store.past.length > 0}
        canRedo={store.future.length > 0}
        onUndo={store.undo}
        onRedo={store.redo}
        canDelete={!!selectedId && !isParcel(selectedId, scene)}
        onDelete={() => {
          if (selectedId) {
            store.deleteFeature(selectedId);
            setSelectedId(null);
          }
        }}
        onFit={fitView}
      />
      <MetricsPanel metrics={metrics} />
    </div>
  );
}

function isParcel(id: string, scene: SceneModel): boolean {
  return scene.features.find((f) => f.id === id)?.kind === 'parcel';
}

function GridLayer({ transform }: { transform: Transform }): JSX.Element {
  const { bbox } = transform;
  const step = GRID_MAJOR_M; // visible reference grid
  const lines: JSX.Element[] = [];
  const x0 = Math.floor(bbox.minx / step) * step;
  const y0 = Math.floor(bbox.miny / step) * step;
  for (let x = x0; x <= bbox.maxx; x += step) {
    const [px, py1] = transform.toPixel([x, bbox.miny]);
    const [, py2] = transform.toPixel([x, bbox.maxy]);
    lines.push(
      <line
        key={`gx-${x}`}
        x1={px}
        y1={py1}
        x2={px}
        y2={py2}
        stroke="#232830"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />,
    );
  }
  for (let y = y0; y <= bbox.maxy; y += step) {
    const [px1] = transform.toPixel([bbox.minx, y]);
    const [px2, py] = transform.toPixel([bbox.maxx, y]);
    lines.push(
      <line
        key={`gy-${y}`}
        x1={px1}
        y1={py}
        x2={px2}
        y2={py}
        stroke="#232830"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />,
    );
  }
  return <g>{lines}</g>;
}

function FeatureShape({
  feature,
  scene,
  transform,
  selected,
  selectable,
}: {
  feature: Feature;
  scene: SceneModel;
  transform: Transform;
  selected: boolean;
  selectable: boolean;
}): JSX.Element | null {
  const outer = feature.rings[0];
  if (!outer || outer.coords.length === 0) return null;
  const st = styleOf(scene, feature.styleRef);
  const fill = st?.fill ?? defaultFill(feature);
  const stroke = selected ? '#4a90d9' : (st?.stroke ?? '#8a8f98');
  const showEdges = feature.kind === 'parcel' || feature.kind === 'building';

  return (
    <g>
      {feature.rings.map((ring, i) => (
        <polygon
          key={i}
          data-feature-id={feature.id}
          points={ringPoints(ring.coords, transform)}
          fill={i === 0 ? fill : '#15181c'}
          stroke={stroke}
          strokeWidth={selected ? 2.5 : 1.5}
          vectorEffect="non-scaling-stroke"
          opacity={0.95}
          style={{ cursor: selectable ? 'pointer' : 'default' }}
        />
      ))}
      {outer.coords.slice(0, -1).map((c, i) => {
        const [px, py] = transform.toPixel(c);
        return (
          <circle
            key={`pt-${i}`}
            cx={px}
            cy={py}
            r={2.5}
            fill="#e6e6e6"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        );
      })}
      {showEdges && !selected && (
        <EdgeLabels ring={outer} transform={transform} />
      )}
    </g>
  );
}

function EdgeLabels({
  ring,
  transform,
}: {
  ring: Feature['rings'][number];
  transform: Transform;
}): JSX.Element {
  const lengths = edgeLengths(ring);
  return (
    <g pointerEvents="none">
      {lengths.map((len, i) => {
        const a = ring.coords[i];
        const b = ring.coords[i + 1];
        if (!a || !b) return null;
        const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const [px, py] = transform.toPixel(mid);
        return (
          <text
            key={`len-${i}`}
            x={px}
            y={py}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={9}
            fill="#c6ccd4"
            style={{ paintOrder: 'stroke' }}
            stroke="#15181c"
            strokeWidth={0.6}
          >
            {len.toFixed(2)} m
          </text>
        );
      })}
    </g>
  );
}

function defaultFill(feature: Feature): string {
  switch (feature.kind) {
    case 'parcel':
      return 'none';
    case 'building':
      return '#c9b79c';
    case 'surface':
      return '#4a4e54';
    case 'context':
      return '#6b6f76';
    default:
      return '#3a3e44';
  }
}

// --- toolbar + metrics overlays ------------------------------------------

function Toolbar({
  tool,
  setTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  canDelete,
  onDelete,
  onFit,
}: {
  tool: Tool;
  setTool: (t: Tool) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canDelete: boolean;
  onDelete: () => void;
  onFit: () => void;
}): JSX.Element {
  return (
    <div
      style={{
        position: 'absolute',
        top: 12,
        left: 12,
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
        padding: 6,
        borderRadius: 10,
        background: 'rgba(20,24,28,0.86)',
        border: '1px solid #2c3036',
      }}
    >
      <ToolBtn active={tool === 'select'} onClick={() => setTool('select')}>
        Select
      </ToolBtn>
      <ToolBtn
        active={tool === 'rect-building'}
        onClick={() => setTool('rect-building')}
      >
        + Building
      </ToolBtn>
      <ToolBtn
        active={tool === 'rect-surface'}
        onClick={() => setTool('rect-surface')}
      >
        + Surface
      </ToolBtn>
      <span style={{ width: 1, background: '#2c3036', margin: '2px 2px' }} />
      <ToolBtn active={false} disabled={!canUndo} onClick={onUndo}>
        Undo
      </ToolBtn>
      <ToolBtn active={false} disabled={!canRedo} onClick={onRedo}>
        Redo
      </ToolBtn>
      <ToolBtn active={false} disabled={!canDelete} onClick={onDelete}>
        Delete
      </ToolBtn>
      <span style={{ width: 1, background: '#2c3036', margin: '2px 2px' }} />
      <ToolBtn active={false} onClick={onFit}>
        Fit
      </ToolBtn>
    </div>
  );
}

function ToolBtn({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: string;
}): JSX.Element {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        minHeight: 34,
        padding: '6px 12px',
        borderRadius: 7,
        border: '1px solid ' + (active ? '#4a90d9' : '#2c3036'),
        background: active ? '#274b6e' : '#20242a',
        color: disabled ? '#585e66' : '#e6e6e6',
        fontSize: 13,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      {children}
    </button>
  );
}

function MetricsPanel({
  metrics,
}: {
  metrics: ReturnType<typeof computeSiteMetrics>;
}): JSX.Element {
  return (
    <div
      style={{
        position: 'absolute',
        left: 12,
        bottom: 12,
        padding: '8px 12px',
        borderRadius: 8,
        background: 'rgba(20,24,28,0.82)',
        border: '1px solid #2c3036',
        fontSize: 12,
        lineHeight: 1.5,
        pointerEvents: 'none',
      }}
    >
      <div>
        Parcel: <strong>{metrics.parcelArea.toFixed(1)} m²</strong>
      </div>
      <div>
        Built ({metrics.buildingCount}):{' '}
        <strong>{metrics.builtArea.toFixed(1)} m²</strong>
      </div>
      <div>
        Coverage: <strong>{(metrics.coverage * 100).toFixed(1)}%</strong> ·
        Free: <strong>{metrics.remaining.toFixed(1)} m²</strong>
      </div>
    </div>
  );
}
