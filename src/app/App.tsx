/**
 * App composition (CONCEPT.md §5). One store, two 2D modes over it: site (the
 * whole parcel) and interior (rooms inside one building). 3D and split view come
 * in later milestones.
 */
import { useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useSceneStore } from './store.ts';
import { SiteView } from '../render2d/SiteView.tsx';
import { InteriorView } from '../render2d/InteriorView.tsx';

type Mode = 'site' | 'interior';

export function App(): JSX.Element {
  const scene = useSceneStore((s) => s.scene);
  const buildings = useMemo(
    () => scene.features.filter((f) => f.kind === 'building'),
    [scene.features],
  );

  const [mode, setMode] = useState<Mode>('site');
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [storey, setStorey] = useState(0);

  const activeBuildingId =
    buildingId && buildings.some((b) => b.id === buildingId)
      ? buildingId
      : (buildings[0]?.id ?? null);

  // Highest storey that already has rooms in the active building. `+` exposes at
  // most the next empty storey, so the user can't page off into empty infinity.
  const maxRoomStorey = useMemo(() => {
    let max = 0;
    for (const f of scene.features) {
      if (f.kind === 'room' && f.parentId === activeBuildingId) {
        max = Math.max(max, f.storey ?? 0);
      }
    }
    return max;
  }, [scene.features, activeBuildingId]);

  const enterInterior = (): void => {
    if (buildings.length === 0) return;
    setMode('interior');
  };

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
        }}
      >
        <strong>web-cad-visualizer</strong>

        <div style={{ display: 'flex', gap: 4, marginLeft: '0.5rem' }}>
          <ModeBtn active={mode === 'site'} onClick={() => setMode('site')}>
            Site
          </ModeBtn>
          <ModeBtn
            active={mode === 'interior'}
            disabled={buildings.length === 0}
            onClick={enterInterior}
          >
            Interior
          </ModeBtn>
        </div>

        {mode === 'interior' && activeBuildingId && (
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
            <ModeBtn
              active={false}
              disabled={storey <= 0}
              onClick={() => setStorey((s) => Math.max(0, s - 1))}
            >
              −
            </ModeBtn>
            <span style={{ minWidth: 14, textAlign: 'center' }}>{storey}</span>
            <ModeBtn
              active={false}
              disabled={storey >= maxRoomStorey + 1}
              onClick={() => setStorey((s) => s + 1)}
            >
              +
            </ModeBtn>
          </div>
        )}

        <span style={{ opacity: 0.6, marginLeft: 'auto', fontSize: '0.8rem' }}>
          {scene.features.length} features ·{' '}
          {scene.frame.crs ?? 'local (no CRS)'}
        </span>
      </header>

      <main style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        {mode === 'site' || !activeBuildingId ? (
          <SiteView />
        ) : (
          <InteriorView
            key={`${activeBuildingId}:${storey}`}
            buildingId={activeBuildingId}
            storey={storey}
          />
        )}
      </main>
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

function ModeBtn({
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
