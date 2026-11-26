/**
 * Decorative topographic field-contour motif for the hero (design §3 imagery
 * plan, item 2). Purely decorative: aria-hidden, no information content.
 */
export function ContourMotif() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 480"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <g fill="none" stroke="#1e4b3c" strokeWidth={1}>
        <path d="M-40 400 C 200 340, 340 420, 560 380 S 900 300, 1240 360" opacity={0.06} />
        <path d="M-40 340 C 220 280, 360 360, 580 320 S 920 240, 1240 300" opacity={0.05} />
        <path d="M-40 280 C 240 220, 380 300, 600 260 S 940 180, 1240 240" opacity={0.04} />
        <path d="M-40 220 C 260 160, 400 240, 620 200 S 960 120, 1240 180" opacity={0.05} />
        <path d="M-40 160 C 280 100, 420 180, 640 140 S 980 60, 1240 120" opacity={0.06} />
      </g>
    </svg>
  );
}
