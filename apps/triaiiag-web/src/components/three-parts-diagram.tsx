/**
 * Hand-authored three-parts system boundary diagram for Jayeone OS.
 * Informative image: role="img" with <title>/<desc>; the page renders the
 * "What we are building" list as the visible text equivalent (skeptic S14).
 */
export function ThreePartsDiagram() {
  return (
    <svg
      viewBox="0 0 760 190"
      role="img"
      aria-labelledby="three-parts-title three-parts-desc"
      className="h-auto w-full max-w-2xl"
    >
      <title id="three-parts-title">
        Jayeone OS — three cooperating parts
      </title>
      <desc id="three-parts-desc">
        One system with three cooperating parts: a farmer app, a customer app,
        and a web gateway, connected by a shared Jayeone OS boundary.
      </desc>
      <rect
        x={8}
        y={8}
        width={744}
        height={174}
        rx={12}
        fill="none"
        stroke="#1e4b3c"
        strokeWidth={1.5}
        strokeDasharray="6 4"
      />
      <text
        x={380}
        y={34}
        textAnchor="middle"
        fontSize={14}
        fontWeight={700}
        fill="#1e4b3c"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        Jayeone OS
      </text>
      <g>
        <rect x={40} y={58} width={200} height={76} rx={10} fill="#ffffff" stroke="#e4e0d6" strokeWidth={1.5} />
        <text x={140} y={88} textAnchor="middle" fontSize={14} fontWeight={600} fill="#20302a" fontFamily="ui-sans-serif, system-ui, sans-serif">
          Farmer app
        </text>
        <text x={140} y={108} textAnchor="middle" fontSize={12} fill="#5c6862" fontFamily="ui-sans-serif, system-ui, sans-serif">
          document · list · orders
        </text>
      </g>
      <g>
        <rect x={280} y={58} width={200} height={76} rx={10} fill="#ffffff" stroke="#e4e0d6" strokeWidth={1.5} />
        <text x={380} y={88} textAnchor="middle" fontSize={14} fontWeight={600} fill="#20302a" fontFamily="ui-sans-serif, system-ui, sans-serif">
          Customer app
        </text>
        <text x={380} y={108} textAnchor="middle" fontSize={12} fill="#5c6862" fontFamily="ui-sans-serif, system-ui, sans-serif">
          browse · cart · checkout
        </text>
      </g>
      <g>
        <rect x={520} y={58} width={200} height={76} rx={10} fill="#ffffff" stroke="#e4e0d6" strokeWidth={1.5} />
        <text x={620} y={88} textAnchor="middle" fontSize={14} fontWeight={600} fill="#20302a" fontFamily="ui-sans-serif, system-ui, sans-serif">
          Web gateway
        </text>
        <text x={620} y={108} textAnchor="middle" fontSize={12} fill="#5c6862" fontFamily="ui-sans-serif, system-ui, sans-serif">
          discovery · journal · admin
        </text>
      </g>
      <g aria-hidden="true">
        <line x1={240} y1={96} x2={280} y2={96} stroke="#5c6862" strokeWidth={1.5} />
        <line x1={480} y1={96} x2={520} y2={96} stroke="#5c6862" strokeWidth={1.5} />
      </g>
    </svg>
  );
}
