import React from 'react';
interface AmericanFlagMarkProps {
  className?: string;
  stitched?: boolean;
  decorative?: boolean;
}

const STAR_CENTERS: Array<{ cx: number; cy: number }> = [];

// Canton dimensions matching official 1.9:1 proportions (190 x 100 viewBox)
const CANTON_W = 76;
const CANTON_H = (100 / 13) * 7; // 53.846

for (let row = 0; row < 9; row++) {
  const isSixRow = row % 2 === 0;
  const cols = isSixRow ? 6 : 5;
  const cy = (CANTON_H / 10) * (row + 1);
  for (let col = 0; col < cols; col++) {
    const stepX = CANTON_W / 12;
    const cx = isSixRow ? stepX * (1 + col * 2) : stepX * (2 + col * 2);
    STAR_CENTERS.push({ cx, cy });
  }
}

function buildFivePointStarPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (-Math.PI / 2) + (i * Math.PI) / 5;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

export function AmericanFlagMark({
  className = 'w-7 h-auto',
  stitched = false,
  decorative = true,
}: AmericanFlagMarkProps) {
  const stripeH = 100 / 13;

  return (
    <svg
      viewBox="0 0 190 100"
      className={className}
      aria-hidden={decorative ? 'true' : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'Embroidered United States flag'}
    >
      {/* Clean white field */}
      <rect width="190" height="100" fill="#FFFFFF" />

      {/* 7 alternating crimson stripes */}
      {[0, 2, 4, 6, 8, 10, 12].map((idx) => (
        <rect
          key={idx}
          x="0"
          y={idx * stripeH}
          width="190"
          height={stripeH + 0.15}
          fill="#B22234"
        />
      ))}

      {/* Subtle woven thread rib texture when stitched flag patch mode is active */}
      {stitched && (
        <g opacity="0.16">
          {Array.from({ length: 19 }).map((_, i) => (
            <line
              key={i}
              x1={i * 10}
              y1="0"
              x2={i * 10}
              y2="100"
              stroke="#0F1B2D"
              strokeWidth="0.7"
            />
          ))}
        </g>
      )}

      {/* Deep Heritage Navy Canton */}
      <rect x="0" y="0" width={CANTON_W} height={CANTON_H} fill="#0F233F" />

      {/* 50 Five-Point Stars */}
      <g fill="#FFFFFF">
        {STAR_CENTERS.map((star, index) => (
          <polygon
            key={index}
            points={buildFivePointStarPoints(star.cx, star.cy, 2.55, 1.0)}
          />
        ))}
      </g>

      {/* Optional embroidered merrowed border inset */}
      {stitched && (
        <rect
          x="2.2"
          y="2.2"
          width="185.6"
          height="95.6"
          fill="none"
          stroke="#0F233F"
          strokeWidth="2.4"
          strokeDasharray="3 1.5"
          opacity="0.75"
        />
      )}
    </svg>
  );
}

