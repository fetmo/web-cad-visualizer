/**
 * Interior mode (CONCEPT.md §7): zoom to one building, draw rooms inside its
 * inner-wall contour. Configures the shared PlanEditor — rooms are contained by
 * the inner contour and snap to the inner walls and grid.
 */
import { useMemo } from 'react';
import { makeTransform } from '../core/transform.ts';
import { bboxOfCoords, centroid, shoelaceArea } from '../core/geometry.ts';
import { DEFAULT_WALL_THICKNESS } from '../core/model.ts';
import {
  computeInteriorMetrics,
  innerContour,
  roomsOf,
} from '../core/interior.ts';
import { useSceneStore } from '../app/store.ts';
import { PlanEditor } from './PlanEditor.tsx';
import type { DrawTool } from './PlanEditor.tsx';
import { EmptyCanvas } from './EmptyCanvas.tsx';
import { MetricsPanel } from './MetricsPanel.tsx';

const BASE_SCALE = 40; // px per meter — interiors are small, so zoom in more
const PAD_M = 1.5;

export function InteriorView({
  buildingId,
  storey,
}: {
  buildingId: string;
  storey: number;
}): JSX.Element {
  const scene = useSceneStore((s) => s.scene);
  const building = useMemo(
    () => scene.features.find((f) => f.id === buildingId),
    [scene.features, buildingId],
  );
  const inner = useMemo(
    () => (building ? innerContour(building, DEFAULT_WALL_THICKNESS) : null),
    [building],
  );
  const outer = building?.rings[0] ?? null;
  const transform = useMemo(() => {
    if (!outer) return null;
    const bb = bboxOfCoords(outer.coords);
    return bb ? makeTransform(bb, BASE_SCALE, PAD_M) : null;
  }, [outer]);

  const rooms = useMemo(
    () => roomsOf(scene, buildingId, storey),
    [scene, buildingId, storey],
  );
  const metrics = useMemo(
    () =>
      computeInteriorMetrics(scene, buildingId, DEFAULT_WALL_THICKNESS, storey),
    [scene, buildingId, storey],
  );

  if (!building || !outer || !transform) {
    return <EmptyCanvas message="Select a building to edit its interior" />;
  }
  if (!inner) {
    return (
      <EmptyCanvas message="This building is too small for an interior at the default wall thickness" />
    );
  }

  const drawTools: DrawTool[] = [
    {
      id: 'rect-room',
      kind: 'room',
      label: '+ Room',
      makeExtra: () => ({ parentId: buildingId, storey }),
    },
  ];

  return (
    <PlanEditor
      transform={transform}
      features={rooms}
      drawTools={drawTools}
      containment={{ ring: inner, kinds: ['room'] }}
      showEdgeLabels={(f) => f.kind === 'room'}
      underlay={
        <g pointerEvents="none">
          {/* exterior wall band */}
          <polygon
            points={pts(outer.coords, transform)}
            fill="#c9b79c"
            stroke="#6b5d4a"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          {/* interior floor (inside the walls) */}
          <polygon
            points={pts(inner.coords, transform)}
            fill="#1b1f24"
            stroke="#4a5058"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      }
      overlay={
        <g pointerEvents="none">
          {rooms.map((r) => {
            const ring = r.rings[0];
            if (!ring) return null;
            const [cx, cy] = centroid(ring);
            const [px, py] = transform.toPixel([cx, cy]);
            return (
              <text
                key={`area-${r.id}`}
                x={px}
                y={py}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={11}
                fill="#dbe4ee"
                style={{ paintOrder: 'stroke' }}
                stroke="#15181c"
                strokeWidth={0.8}
              >
                {shoelaceArea(ring).toFixed(1)} m²
              </text>
            );
          })}
        </g>
      }
      metricsPanel={
        <MetricsPanel
          tone={metrics.overCapacity ? 'warn' : undefined}
          rows={[
            ['Usable', `${metrics.usableArea.toFixed(1)} m²`],
            [
              `Rooms (${metrics.roomCount})`,
              `${metrics.roomArea.toFixed(1)} m²`,
            ],
            [
              metrics.overCapacity ? '⚠ Over capacity' : 'Free',
              `${metrics.remaining.toFixed(1)} m²`,
            ],
            ['Storey', `${storey}`],
          ]}
        />
      }
    />
  );
}

function pts(
  coords: readonly (readonly number[])[],
  t: ReturnType<typeof makeTransform>,
): string {
  return coords
    .map((c) => {
      const [px, py] = t.toPixel([c[0] as number, c[1] as number]);
      return `${px.toFixed(2)},${py.toFixed(2)}`;
    })
    .join(' ');
}
