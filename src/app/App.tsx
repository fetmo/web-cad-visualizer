import { createEmptyScene } from '../core/model.ts';

/**
 * M0 shell: boots an empty canvas. The `SceneModel` is created up front so the
 * data contract is exercised from the very first render; feature UI arrives in
 * later milestones (see CONCEPT.md §14).
 */
export function App(): JSX.Element {
  const scene = createEmptyScene();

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
        }}
      >
        <strong>web-cad-visualizer</strong>{' '}
        <span style={{ opacity: 0.6 }}>
          — metric planning tool ({scene.units}, {scene.features.length}{' '}
          features)
        </span>
      </header>
      <main style={{ flex: 1, position: 'relative' }}>
        <svg
          className="cad-canvas"
          width="100%"
          height="100%"
          role="img"
          aria-label="Empty site canvas"
          style={{ display: 'block', background: '#15181c' }}
        >
          <text
            x="50%"
            y="50%"
            textAnchor="middle"
            fill="#4a5058"
            fontSize="14"
          >
            Empty canvas — import or draw a site (coming in M1)
          </text>
        </svg>
      </main>
    </div>
  );
}
