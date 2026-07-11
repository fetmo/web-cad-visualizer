/** Bottom-left metrics overlay shared by site and interior modes. */
export function MetricsPanel({
  rows,
  tone,
}: {
  rows: [string, string][];
  tone?: 'warn';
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
        border: '1px solid ' + (tone === 'warn' ? '#a9603f' : '#2c3036'),
        fontSize: 12,
        lineHeight: 1.5,
        pointerEvents: 'none',
      }}
    >
      {rows.map(([label, value]) => (
        <div key={label}>
          {label}: <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
