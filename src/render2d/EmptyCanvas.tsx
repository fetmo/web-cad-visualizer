/** Placeholder shown when there is nothing to render (no bbox). */
export function EmptyCanvas({
  message = 'Empty canvas — import or load a site',
}: {
  message?: string;
}): JSX.Element {
  return (
    <svg
      className="cad-canvas"
      width="100%"
      height="100%"
      role="img"
      aria-label="Empty canvas"
      style={{ display: 'block', background: '#15181c' }}
    >
      <text x="50%" y="50%" textAnchor="middle" fill="#4a5058" fontSize="14">
        {message}
      </text>
    </svg>
  );
}
