import { cn } from "@/lib/utils";

/**
 * Christmas decorations for dark sections: falling snow, a string of lights
 * and a line of fir trees on snow. Pure SVG and CSS (`xmas-*` in globals.css),
 * so they work in server and client components alike.
 */

/** Snow falling over the whole parent (it needs `relative overflow-hidden`). */
export function Snowfall({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("xmas-snow pointer-events-none absolute inset-0", className)}
    />
  );
}

/** Gold, green, warm white and red. */
const BULB_COLORS = ["#e8c872", "#3fae6a", "#fff4d6", "#e0352b"];
const SAG_COUNT = 8;
const SAG_WIDTH = 150;
const WIRE_TOP = 6;
const SAG_DEPTH = 64;

/** Height of the wire at `t` (0-1) along one sag: a quadratic dip. */
function wireY(t: number): number {
  return WIRE_TOP + SAG_DEPTH * t * (1 - t);
}

const WIRE_PATH = [
  `M0 ${WIRE_TOP}`,
  ...Array.from(
    { length: SAG_COUNT },
    (_, i) =>
      `Q${i * SAG_WIDTH + SAG_WIDTH / 2} ${WIRE_TOP + SAG_DEPTH / 2} ${(i + 1) * SAG_WIDTH} ${WIRE_TOP}`,
  ),
].join(" ");

const BULBS = Array.from({ length: SAG_COUNT }, (_, sag) =>
  [0.25, 0.5, 0.75].map((t) => ({ x: sag * SAG_WIDTH + SAG_WIDTH * t, y: wireY(t) })),
).flat();

/** A string of twinkling lights across the top of a section. */
export function Garland({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${SAG_COUNT * SAG_WIDTH} 48`}
      preserveAspectRatio="xMidYMin slice"
      className={cn("pointer-events-none block h-12 w-full", className)}
    >
      <path d={WIRE_PATH} fill="none" stroke="#0d2419" strokeOpacity={0.85} strokeWidth={2} />
      {BULBS.map((bulb, index) => (
        <g key={index} transform={`translate(${bulb.x} ${bulb.y})`}>
          <rect x={-2.5} y={-1} width={5} height={5} rx={1} fill="#1f2a24" />
          <ellipse
            cx={0}
            cy={10}
            rx={4.5}
            ry={7}
            fill="currentColor"
            className="xmas-bulb"
            style={{
              color: BULB_COLORS[index % BULB_COLORS.length],
              animationDelay: `${((index * 7) % 11) * 0.23}s`,
            }}
          />
        </g>
      ))}
    </svg>
  );
}

const GROUND = 132;

/** Back row: taller and darker; the tallest carry a star. */
const BACK_TREES: [number, number][] = [
  [30, 78], [120, 104], [205, 70], [300, 96], [390, 84], [470, 110], [560, 74],
  [650, 100], [735, 88], [830, 112], [915, 72], [1000, 98], [1090, 86], [1170, 106],
];
const FRONT_TREES: [number, number][] = [
  [75, 52], [160, 64], [255, 48], [345, 60], [430, 56], [515, 66], [605, 50],
  [695, 62], [780, 54], [870, 68], [955, 50], [1045, 60], [1130, 56],
];

/** Three stacked triangles: [apex, bottom, half width], as fractions of the height. */
const TIERS: [number, number, number][] = [
  [0, 0.45, 0.2],
  [0.22, 0.72, 0.28],
  [0.45, 0.98, 0.36],
];

function treeTiers(x: number, h: number): string[] {
  const top = GROUND - h;
  return TIERS.map(([apex, bottom, half]) => {
    const apexY = (top + apex * h).toFixed(1);
    const baseY = (top + bottom * h).toFixed(1);
    const dx = half * h;
    return `${x},${apexY} ${(x - dx).toFixed(1)},${baseY} ${(x + dx).toFixed(1)},${baseY}`;
  });
}

function starPath(x: number, y: number): string {
  const r = 6;
  const k = 1.8;
  return `M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z`;
}

/**
 * Fir trees standing in snow along the bottom of a section. The snow is the
 * page's cream, so the section flows into the one below.
 */
export function TreeLine({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 1200 140"
      preserveAspectRatio="xMidYMax slice"
      className={cn("pointer-events-none block h-24 w-full sm:h-32", className)}
    >
      {BACK_TREES.map(([x, h]) => (
        <g key={`b${x}`} fill="#0c2519">
          {treeTiers(x, h).map((points) => (
            <polygon key={points} points={points} />
          ))}
        </g>
      ))}
      {BACK_TREES.filter(([, h]) => h >= 104).map(([x, h], index) => (
        <path
          key={`s${x}`}
          d={starPath(x, GROUND - h - 4)}
          fill="currentColor"
          className="xmas-bulb"
          style={{ color: "#e8c872", animationDelay: `${index * 0.8}s` }}
        />
      ))}
      {FRONT_TREES.map(([x, h]) => (
        <g key={`f${x}`} fill="#133a28">
          {treeTiers(x, h).map((points) => (
            <polygon key={points} points={points} />
          ))}
        </g>
      ))}
      <path
        d="M0 127 C150 119 300 133 450 126 S750 119 900 127 S1100 132 1200 123 V140 H0 Z"
        fill="var(--color-cream)"
      />
    </svg>
  );
}
