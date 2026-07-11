/**
 * Site mode (CONCEPT.md §6): the whole model on the parcel. Configures the shared
 * PlanEditor — buildings are contained by the parcel; surfaces/context are not.
 */
import { useMemo } from 'react';
import { makeTransform } from '../core/transform.ts';
import { bboxOfFeatures } from '../core/geometry.ts';
import { computeSiteMetrics } from '../core/metrics.ts';
import { useSceneStore } from '../app/store.ts';
import { PlanEditor } from './PlanEditor.tsx';
import type { DrawTool } from './PlanEditor.tsx';
import { EmptyCanvas } from './EmptyCanvas.tsx';
import { MetricsPanel } from './MetricsPanel.tsx';
import { canDeleteSiteFeature } from './sitePolicy.ts';

const BASE_SCALE = 12; // px per meter (base; the SVG then fits to its container)
const PAD_M = 3; // world padding, meters

const DRAW_TOOLS: DrawTool[] = [
  { id: 'rect-building', kind: 'building', label: '+ Building' },
  { id: 'rect-surface', kind: 'surface', label: '+ Surface' },
];

export function SiteView(): JSX.Element {
  const scene = useSceneStore((s) => s.scene);
  // The site plan shows site-level features; rooms are interior detail and are
  // edited in interior mode, not drawn on the site plan (CONCEPT.md §6).
  const siteFeatures = useMemo(
    () => scene.features.filter((f) => f.kind !== 'room'),
    [scene.features],
  );
  const bbox = useMemo(() => bboxOfFeatures(siteFeatures), [siteFeatures]);
  const transform = useMemo(
    () => (bbox ? makeTransform(bbox, BASE_SCALE, PAD_M) : null),
    [bbox],
  );
  const parcel = useMemo(
    () => siteFeatures.find((f) => f.kind === 'parcel'),
    [siteFeatures],
  );
  const metrics = useMemo(() => computeSiteMetrics(scene), [scene]);

  if (!bbox || !transform) return <EmptyCanvas />;

  const containment =
    parcel?.rings[0] != null
      ? { ring: parcel.rings[0], kinds: ['building'] as const }
      : undefined;

  return (
    <PlanEditor
      transform={transform}
      features={siteFeatures}
      drawTools={DRAW_TOOLS}
      canDelete={canDeleteSiteFeature}
      containment={
        containment
          ? { ring: containment.ring, kinds: [...containment.kinds] }
          : undefined
      }
      metricsPanel={
        <MetricsPanel
          rows={[
            ['Parcel', `${metrics.parcelArea.toFixed(1)} m²`],
            [
              `Built (${metrics.buildingCount})`,
              `${metrics.builtArea.toFixed(1)} m²`,
            ],
            [
              'Coverage',
              `${(metrics.coverage * 100).toFixed(1)}%  ·  Free ${metrics.remaining.toFixed(1)} m²`,
            ],
          ]}
        />
      }
    />
  );
}
