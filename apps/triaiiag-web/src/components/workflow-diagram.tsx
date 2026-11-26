type WorkflowDiagramProps = {
  /** Heading level context for the caption; the caption is rendered by the parent. */
  caption: string;
};

const STAGES = [
  { n: 1, line1: "Farmer", line2: "documentation" },
  { n: 2, line1: "AI", line2: "assistance" },
  { n: 3, line1: "Governed", line2: "listing" },
  { n: 4, line1: "Customer", line2: "commerce" },
  { n: 5, line1: "Fulfilment", line2: "" },
] as const;

/**
 * Hand-authored Jayeone OS workflow diagram (design direction, B7).
 * Informative image: role="img" with <title>/<desc>, a visible caption,
 * and the caller renders the ordered-list text equivalent beside it (skeptic S14).
 */
export function WorkflowDiagram({ caption }: WorkflowDiagramProps) {
  return (
    <figure className="m-0">
      <svg
        viewBox="0 0 920 150"
        role="img"
        aria-labelledby="workflow-diagram-title workflow-diagram-desc"
        className="h-auto w-full max-w-3xl"
      >
        <title id="workflow-diagram-title">
          Jayeone OS workflow — design direction
        </title>
        <desc id="workflow-diagram-desc">
          Five stages from farmer to customer: farmer documentation, AI
          assistance, governed listing, customer commerce, fulfilment.
        </desc>
        {STAGES.map((stage, i) => {
          const x = 10 + i * 182;
          return (
            <g key={stage.n}>
              <rect
                x={x}
                y={30}
                width={160}
                height={76}
                rx={10}
                fill="#ffffff"
                stroke="#e4e0d6"
                strokeWidth={1.5}
              />
              <text
                x={x + 16}
                y={58}
                fontSize={13}
                fontWeight={700}
                fill="#9c4a2f"
                fontFamily="ui-sans-serif, system-ui, sans-serif"
              >
                {`0${stage.n}`}
              </text>
              <text
                x={x + 16}
                y={78}
                fontSize={14}
                fontWeight={600}
                fill="#20302a"
                fontFamily="ui-sans-serif, system-ui, sans-serif"
              >
                {stage.line1}
              </text>
              {stage.line2 ? (
                <text
                  x={x + 16}
                  y={95}
                  fontSize={14}
                  fontWeight={600}
                  fill="#20302a"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                >
                  {stage.line2}
                </text>
              ) : null}
              {i < STAGES.length - 1 ? (
                <g aria-hidden="true">
                  <line
                    x1={x + 162}
                    y1={68}
                    x2={x + 178}
                    y2={68}
                    stroke="#5c6862"
                    strokeWidth={1.5}
                  />
                  <polygon
                    points={`${x + 178},68 ${x + 172},64.5 ${x + 172},71.5`}
                    fill="#5c6862"
                  />
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 text-sm text-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}
