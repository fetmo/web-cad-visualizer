/**
 * Site mode (CONCEPT.md §6) — read-only 2D SVG rendering of the model.
 *
 * A view, not a store: it reads world meters and derives pixels via the single
 * `transform.ts` mapping (CLAUDE.md #2, #3). No edits, no snapping, no
 * constraints yet — those are M2. Touch + pinch pan/zoom is view-only and safe
 * to include; the SVG sets `touch-action: none` (CLAUDE.md #8).
 */
import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent } from 'react';
import type { Feature, SceneModel, Style } from '../core/model.ts';
import { makeTransform } from '../core/transform.ts';
import type { Transform } from '../core/transform.ts';
import { bboxOfFeatures, edgeLengths, shoelaceArea } from '../core/geometry.ts';

const BASE_SCALE = 12; // px per meter (base; on-screen scale then fits to container)
const PAD_M = 2; // world padding, meters
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 12;

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function styleOf(
  model: SceneModel,
  ref: string | undefined,
): Style | undefined {
  return ref ? model.styles.find((s) => s.id === ref) : undefined;
}

/** Build the "x,y x,y ..." attribute for a ring's outer/hole in pixel space. */
function ringPoints(
  coords: Feature['rings'][number]['coords'],
  t: Transform,
): string {
  return coords
    .map((c) => {
      const [px, py] = t.toPixel(c);
      return `${px.toFixed(2)},${py.toFixed(2)}`;
    })
    .join(' ');
}

export function SiteView({ scene }: { scene: SceneModel }): JSX.Element {
  const bbox = useMemo(() => bboxOfFeatures(scene.features), [scene.features]);
  const transform = useMemo(
    () => (bbox ? makeTransform(bbox, BASE_SCALE, PAD_M) : null),
    [bbox],
  );

  if (!bbox || !transform) {
    return <EmptyCanvas />;
  }
  return <SiteCanvas scene={scene} transform={transform} />;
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

function SiteCanvas({
  scene,
  transform,
}: {
  scene: SceneModel;
  transform: Transform;
}): JSX.Element {
  const { W, H } = transform;
  const [view, setView] = useState<ViewBox>({ x: 0, y: 0, w: W, h: H });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchState = useRef<{ dist: number; cx: number; cy: number } | null>(
    null,
  );
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Convert a client point to current view (SVG user) coordinates.
  const clientToView = (clientX: number, clientY: number): [number, number] => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return [view.x, view.y];
    const fx = (clientX - rect.left) / rect.width;
    const fy = (clientY - rect.top) / rect.height;
    return [view.x + fx * view.w, view.y + fy * view.h];
  };

  const zoomAt = (factor: number, cx: number, cy: number): void => {
    setView((v) => {
      const current = W / v.w; // current zoom level (1 = fit)
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current * factor));
      const nw = W / next;
      const nh = H / next;
      // keep (cx,cy) fixed under the zoom
      const rx = (cx - v.x) / v.w;
      const ry = (cy - v.y) / v.h;
      return { x: cx - rx * nw, y: cy - ry * nh, w: nw, h: nh };
    });
  };

  const onWheel = (e: WheelEvent<SVGSVGElement>): void => {
    const [cx, cy] = clientToView(e.clientX, e.clientY);
    zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, cx, cy);
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>): void => {
    svgRef.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (!pointers.current.has(e.pointerId)) return;
    const prev = pointers.current.get(e.pointerId)!;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];

    if (pts.length >= 2) {
      // Pinch: zoom around the midpoint of the first two pointers.
      const [a, b] = pts as [
        { x: number; y: number },
        { x: number; y: number },
      ];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const midClient = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const [cx, cy] = clientToView(midClient.x, midClient.y);
      if (pinchState.current) {
        const factor = dist / pinchState.current.dist || 1;
        zoomAt(factor, cx, cy);
      }
      pinchState.current = { dist, cx, cy };
      return;
    }

    // Single-pointer pan: translate the viewBox by the world-equivalent delta.
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const dx = ((e.clientX - prev.x) / rect.width) * view.w;
    const dy = ((e.clientY - prev.y) / rect.height) * view.h;
    setView((v) => ({ ...v, x: v.x - dx, y: v.y - dy }));
  };

  const endPointer = (e: ReactPointerEvent<SVGSVGElement>): void => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchState.current = null;
  };

  const metrics = useMemo(() => computeMetrics(scene), [scene]);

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
        aria-label="Site plan"
        style={{ display: 'block', background: '#15181c', touchAction: 'none' }}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
      >
        {scene.features.map((f) => (
          <FeatureShape
            key={f.id}
            feature={f}
            scene={scene}
            transform={transform}
          />
        ))}
      </svg>
      <MetricsPanel metrics={metrics} />
    </div>
  );
}

function FeatureShape({
  feature,
  scene,
  transform,
}: {
  feature: Feature;
  scene: SceneModel;
  transform: Transform;
}): JSX.Element | null {
  const outer = feature.rings[0];
  if (!outer || outer.coords.length === 0) return null;
  const st = styleOf(scene, feature.styleRef);
  const fill = st?.fill ?? defaultFill(feature);
  const stroke = st?.stroke ?? '#8a8f98';
  const showEdges = feature.kind === 'parcel' || feature.kind === 'building';

  return (
    <g>
      {feature.rings.map((ring, i) => (
        <polygon
          key={i}
          points={ringPoints(ring.coords, transform)}
          fill={i === 0 ? fill : '#15181c'}
          stroke={stroke}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          opacity={0.95}
        />
      ))}
      {/* Corner points */}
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
          />
        );
      })}
      {showEdges && <EdgeLabels ring={outer} transform={transform} />}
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
    <g>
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
            {formatMeters(len)}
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

// --- metrics overlay ------------------------------------------------------

interface SiteMetrics {
  parcelArea: number;
  builtArea: number;
  ratio: number;
  buildings: number;
}

function computeMetrics(scene: SceneModel): SiteMetrics {
  const parcel = scene.features.find((f) => f.kind === 'parcel');
  const parcelArea = parcel?.rings[0] ? shoelaceArea(parcel.rings[0]) : 0;
  const buildings = scene.features.filter((f) => f.kind === 'building');
  let builtArea = 0;
  for (const b of buildings) {
    if (b.rings[0]) builtArea += shoelaceArea(b.rings[0]);
  }
  return {
    parcelArea,
    builtArea,
    ratio: parcelArea > 0 ? builtArea / parcelArea : 0,
    buildings: buildings.length,
  };
}

function MetricsPanel({ metrics }: { metrics: SiteMetrics }): JSX.Element {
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
        Parcel: <strong>{formatArea(metrics.parcelArea)}</strong>
      </div>
      <div>
        Built ({metrics.buildings}):{' '}
        <strong>{formatArea(metrics.builtArea)}</strong>
      </div>
      <div>
        Coverage: <strong>{(metrics.ratio * 100).toFixed(1)}%</strong>
      </div>
    </div>
  );
}

// --- formatting -----------------------------------------------------------

function formatMeters(m: number): string {
  return `${m.toFixed(2)} m`;
}

function formatArea(m2: number): string {
  return `${m2.toFixed(1)} m²`;
}
