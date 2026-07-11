/**
 * App composition (CONCEPT.md §5). M1 shows a single site mode reading from the
 * one Zustand store. Mode switching (interior / 3d), split view, and editing
 * arrive in later milestones.
 */
import { useSceneStore } from './store.ts';
import { SiteView } from '../render2d/SiteView.tsx';

export function App(): JSX.Element {
  const scene = useSceneStore((s) => s.scene);
  const crs = scene.frame.crs;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
      }}
    >
      <header
        style={{
          padding: '0.5rem 1rem',
          borderBottom: '1px solid #2c3036',
          fontSize: '0.9rem',
          display: 'flex',
          alignItems: 'baseline',
          gap: '0.75rem',
        }}
      >
        <strong>web-cad-visualizer</strong>
        <span style={{ opacity: 0.6 }}>site mode</span>
        <span style={{ opacity: 0.6, marginLeft: 'auto', fontSize: '0.8rem' }}>
          {scene.features.length} features · {crs ?? 'local (no CRS)'}
        </span>
      </header>
      <main style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        <SiteView scene={scene} />
      </main>
    </div>
  );
}
