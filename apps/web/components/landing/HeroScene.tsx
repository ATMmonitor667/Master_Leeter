import s from "./HeroScene.module.css";

/**
 * The landing artwork: a flat, layered night landscape with one lit room at the
 * end of a winding path. Pure SVG, server-rendered, no JavaScript. Every colour
 * comes from the theme tokens (see HeroScene.module.css), so it follows light
 * and dark mode. Motion is CSS only and stops under prefers-reduced-motion.
 */

// [x, baseY, height] for each pine. Back rows first so nearer trees overlap.
const PINES_BACK: Array<[number, number, number]> = [
  [36, 430, 74], [70, 436, 96], [104, 432, 66], [470, 424, 70], [506, 430, 92], [548, 426, 70], [580, 432, 84],
];
const PINES_FRONT: Array<[number, number, number]> = [
  [18, 500, 120], [62, 512, 150], [112, 506, 104], [150, 516, 82], [452, 514, 92], [500, 506, 138], [552, 512, 158], [596, 504, 110],
];
// Small stars: [x, y, r]. Sparkles: [x, y, size].
const STARS: Array<[number, number, number]> = [
  [44, 52, 1.4], [98, 118, 1], [152, 40, 1.2], [214, 92, 1], [262, 30, 1.5], [318, 70, 1], [532, 46, 1.3],
  [566, 132, 1], [498, 98, 1.1], [584, 214, 1.2], [30, 188, 1], [128, 206, 1.1], [190, 160, 1], [352, 22, 1],
];
const SPARKLES: Array<[number, number, number]> = [[82, 76, 9], [236, 148, 6], [552, 84, 8], [314, 118, 5]];

function pine(x: number, base: number, h: number) {
  const w = h * 0.42;
  // Three stacked tiers and a short trunk, as one path.
  const tier = (top: number, bottom: number, half: number) =>
    `M${x} ${top} L${x + half} ${bottom} L${x - half} ${bottom} Z`;
  return [
    tier(base - h, base - h * 0.52, w * 0.62),
    tier(base - h * 0.74, base - h * 0.24, w * 0.82),
    tier(base - h * 0.48, base - h * 0.04, w),
    `M${x - h * 0.03} ${base - h * 0.06} h${h * 0.06} v${h * 0.1} h${-h * 0.06} Z`,
  ].join(" ");
}

function sparkle(x: number, y: number, r: number) {
  const k = r * 0.22;
  return `M${x} ${y - r} Q${x + k} ${y - k} ${x + r} ${y} Q${x + k} ${y + k} ${x} ${y + r} Q${x - k} ${y + k} ${x - r} ${y} Q${x - k} ${y - k} ${x} ${y - r} Z`;
}

export function HeroScene({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      className={s.scene}
      data-compact={compact || undefined}
      viewBox="0 0 600 540"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="heroSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={s.skyTop} />
          <stop offset="0.62" className={s.skyLow} />
        </linearGradient>
        <radialGradient id="heroMoonGlow">
          <stop offset="0" className={s.glowCore} />
          <stop offset="1" className={s.glowEdge} />
        </radialGradient>
        <radialGradient id="heroWindowGlow">
          <stop offset="0" className={s.lampCore} />
          <stop offset="1" className={s.lampEdge} />
        </radialGradient>
      </defs>

      {/* Sky */}
      <rect className={s.sky} width="600" height="540" />
      <g className={s.stars}>
        {STARS.map(([x, y, r], i) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} style={{ animationDelay: `${(i % 7) * 0.6}s` }} />
        ))}
      </g>
      <g className={s.sparkles}>
        {SPARKLES.map(([x, y, r], i) => (
          <path key={`${x}-${y}`} d={sparkle(x, y, r)} style={{ animationDelay: `${i * 1.3}s` }} />
        ))}
      </g>

      {/* Moon, its halo and a thin ring */}
      <circle className={s.moonGlow} cx="404" cy="196" r="150" />
      <circle className={s.moonRing} cx="404" cy="196" r="88" />
      <circle className={s.moon} cx="404" cy="196" r="62" />
      <circle className={s.moonShade} cx="380" cy="214" r="12" />
      <circle className={s.moonShade} cx="428" cy="180" r="7" />

      {/* Clouds drift slowly across the moon */}
      <g className={s.clouds}>
        <rect x="300" y="222" width="190" height="9" rx="4.5" />
        <rect x="350" y="240" width="120" height="7" rx="3.5" />
        <rect x="96" y="258" width="150" height="8" rx="4" />
      </g>

      {/* Birds */}
      <g className={s.birds}>
        <path d="M300 132 q6 -6 12 0 q6 -6 12 0" />
        <path d="M330 112 q5 -5 10 0 q5 -5 10 0" />
        <path d="M282 104 q4 -4 8 0 q4 -4 8 0" />
      </g>

      {/* Far ridge */}
      <path className={s.far} d="M0 330 L70 288 L120 312 L196 258 L262 300 L318 270 L392 318 L470 262 L540 300 L600 280 V540 H0 Z" />
      <path className={s.farLit} d="M196 258 L232 300 L262 300 Z M470 262 L500 304 L540 300 Z M70 288 L92 318 L120 312 Z" />

      {/* Middle ridge */}
      <path className={s.mid} d="M0 372 L88 334 L150 360 L232 322 L300 352 L384 318 L456 356 L540 330 L600 350 V540 H0 Z" />
      <path className={s.midLit} d="M384 318 L420 360 L456 356 Z M88 334 L118 366 L150 360 Z" />

      {/* The hill with the room on top */}
      <path className={s.hill} d="M0 452 L96 404 L176 372 L250 340 L322 370 L410 404 L520 430 L600 420 V540 H0 Z" />
      <path className={s.hillLit} d="M250 340 L322 370 L410 404 L330 404 L286 380 Z" />

      {/* Window light falling on the hill */}
      <circle className={s.lamp} cx="244" cy="320" r="70" />

      {/* The room */}
      <g className={s.cabin}>
        <rect className={s.chimney} x="266" y="284" width="9" height="20" />
        <path className={s.roof} d="M214 314 L248 282 L282 314 Z" />
        <rect className={s.walls} x="222" y="312" width="52" height="32" />
        <rect className={s.window} x="230" y="320" width="14" height="12" rx="1.5" />
        <path className={s.mullion} d="M237 320 v12 M230 326 h14" />
        <rect className={s.door} x="254" y="322" width="12" height="22" rx="1.5" />
      </g>

      {/* Pines */}
      <g className={s.pinesBack}>
        {PINES_BACK.map(([x, b, h]) => <path key={`b${x}`} d={pine(x, b, h)} />)}
      </g>
      <path className={s.ground} d="M0 500 Q150 478 300 496 T600 490 V540 H0 Z" />
      {/* Path up to the door */}
      <path className={s.path} d="M330 540 C300 500 196 492 214 452 C232 414 306 420 290 384 C280 362 262 356 262 342" />
      <path className={s.pathEdge} d="M330 540 C300 500 196 492 214 452 C232 414 306 420 290 384 C280 362 262 356 262 342" />

      <g className={s.pinesFront}>
        {PINES_FRONT.map(([x, b, h]) => <path key={`f${x}`} d={pine(x, b, h)} />)}
      </g>
    </svg>
  );
}
