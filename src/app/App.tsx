/**
 * App composition (CONCEPT.md §5). One store, three views over it: site (2D),
 * interior (2D), and 3d. A split layout shows a 2D editor beside the live 3D
 * viewport — 2D edits update 3D on the fly (invariant #5).
 */
import { lazy, Suspense, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useSceneStore } from './store.ts';
import { SiteView } from '../render2d/SiteView.tsx';
import { InteriorView } from '../render2d/InteriorView.tsx';

// 3D is opt-in (the layout defaults to '2d'), so three.js + OrbitControls are
// code-split into their own chunk and fetched only when the user first switches
// to a 3D / Split layout — keeping three.js out of the common 2D first paint.
const View3D = lazy(() =>
  import('../render3d/View3D.tsx').then((m) => ({ default: m.View3D })),
);

type Layout = '2d' | '3d' | 'split';
type View2D = 'site' | 'interior';

export function App(): JSX.Element {
  const scene = useSceneStore((s) => s.scene);
  const buildings = useMemo(
    () => scene.features.filter((f) => f.kind === 'building'),
    [scene.features],
  );

  const [layout, setLayout] = useState<Layout>('2d');
  const [view2d, setView2d] = useState<View2D>('site');
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [storey, setStorey] = useState(0);

  const activeBuildingId =
    buildingId && buildings.some((b) => b.id === buildingId)
      ? buildingId
      : (buildings[0]?.id ?? null);

  const maxRoomStorey = useMemo(() => {
    let max = 0;
    for (const f of scene.features) {
      if (f.kind === 'room' && f.parentId === activeBuildingId) {
        max = Math.max(max, f.storey ?? 0);
      }
    }
    return max;
  }, [scene.features, activeBuildingId]);

  const show2d = layout !== '3d';
  const show3d = layout !== '2d';
  const interiorActive = view2d === 'interior' && !!activeBuildingId;

  const twoDPane =
    interiorActive && activeBuildingId ? (
      <InteriorView
        key={`${activeBuildingId}:${storey}`}
        buildingId={activeBuildingId}
        storey={storey}
      />
    ) : (
      <SiteView />
    );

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
          padding: '0.4rem 1rem',
          borderBottom: '1px solid #2c3036',
          fontSize: '0.9rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          flexWrap: 'wrap',
        }}
      >
        <strong>web-cad-visualizer</strong>

        {/* Layout */}
        <div style={{ display: 'flex', gap: 4, marginLeft: '0.5rem' }}>
          <Btn active={layout === '2d'} onClick={() => setLayout('2d')}>
            2D
          </Btn>
          <Btn active={layout === '3d'} onClick={() => setLayout('3d')}>
            3D
          </Btn>
          <Btn active={layout === 'split'} onClick={() => setLayout('split')}>
            Split
          </Btn>
        </div>

        {/* 2D content selector */}
        {show2d && (
          <div style={{ display: 'flex', gap: 4 }}>
            <Btn active={view2d === 'site'} onClick={() => setView2d('site')}>
              Site
            </Btn>
            <Btn
              active={view2d === 'interior'}
              disabled={buildings.length === 0}
              onClick={() => setView2d('interior')}
            >
              Interior
            </Btn>
          </div>
        )}

        {/* Interior building + storey */}
        {show2d && interiorActive && activeBuildingId && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <select
              value={activeBuildingId}
              onChange={(e) => setBuildingId(e.target.value)}
              style={selectStyle}
            >
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label ?? b.id}
                </option>
              ))}
            </select>
            <span style={{ opacity: 0.6, fontSize: '0.8rem' }}>Storey</span>
            <Btn
              active={false}
              disabled={storey <= 0}
              onClick={() => setStorey((s) => Math.max(0, s - 1))}
            >
              −
            </Btn>
            <span style={{ minWidth: 14, textAlign: 'center' }}>{storey}</span>
            <Btn
              active={false}
              disabled={storey >= maxRoomStorey + 1}
              onClick={() => setStorey((s) => s + 1)}
            >
              +
            </Btn>
          </div>
        )}

        <span style={{ opacity: 0.6, marginLeft: 'auto', fontSize: '0.8rem' }}>
          {scene.features.length} features ·{' '}
          {scene.frame.crs ?? 'local (no CRS)'}
        </span>
      </header>

      <main
        style={{ flex: 1, position: 'relative', minHeight: 0, display: 'flex' }}
      >
        {show2d && (
          <div
            style={{
              position: 'relative',
              flex: 1,
              minWidth: 0,
              borderRight: show3d ? '1px solid #2c3036' : undefined,
            }}
          >
            {twoDPane}
          </div>
        )}
        {show3d && (
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <Suspense fallback={<ViewLoading />}>
              <View3D />
            </Suspense>
          </div>
        )}
      </main>
    </div>
  );
}

function ViewLoading(): JSX.Element {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#585e66',
        fontSize: 13,
      }}
    >
      Loading 3D…
    </div>
  );
}

const selectStyle: CSSProperties = {
  background: '#20242a',
  color: '#e6e6e6',
  border: '1px solid #2c3036',
  borderRadius: 7,
  padding: '5px 8px',
  fontSize: 13,
  minHeight: 32,
};

function Btn({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        minHeight: 32,
        padding: '5px 12px',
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
