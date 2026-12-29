import { useId } from 'react';

interface CelestialAstrolabeProps {
  /** Active Earthly Branch index (0 = 子, 1 = 丑, ..., 11 = 亥) */
  activeBranchIdx?: number;
  /** 'cover' shows the full celestial starburst + 24 rays + 12 moons; 'medallion' frames the inner plate without obscuring center art */
  variant?: 'cover' | 'medallion';
  className?: string;
}

const STAR_SPECKS: Array<[number, number, number]> = [
  [36, 86, 1.15],
  [82, 34, 1.2],
  [218, 34, 1.1],
  [264, 86, 1.25],
  [268, 214, 1.15],
  [216, 266, 1.2],
  [84, 266, 1.15],
  [32, 214, 1.1],
  [112, 74, 0.9],
  [188, 74, 0.9],
  [226, 122, 0.9],
  [226, 178, 0.9],
  [188, 226, 0.9],
  [112, 226, 0.9],
  [74, 178, 0.9],
  [74, 122, 0.9],
];

/**
 * Renders an 8-point elongated diamond starburst path matching the attached celestial dial.
 */
function buildStarburstPath(
  cx: number,
  cy: number,
  majorR: number,
  minorR: number,
  innerR: number,
  points: number = 8,
): string {
  const step = Math.PI / points;
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i += 1) {
    const angle = -Math.PI / 2 + i * step;
    const isVertex = i % 2 === 0;
    const radius = isVertex ? (i % 4 === 0 ? majorR : minorR) : innerR;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    coords.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `${coords.join(' ')} Z`;
}

/**
 * Renders each of the 12 lunar phases along the outer ring (index 0..11 matching 子..亥).
 */
function LunarPhaseGlyph({
  cx,
  cy,
  r,
  phaseIndex,
  isActive,
  clipPrefix,
}: {
  cx: number;
  cy: number;
  r: number;
  phaseIndex: number;
  isActive: boolean;
  clipPrefix: string;
}) {
  const clipId = `${clipPrefix}-moon-${phaseIndex}`;
  // Normalized phase progression around the 12 sectors (0 = 新月/朔, 6 = 满月/望)
  const angle = (phaseIndex / 12) * Math.PI * 2;
  const illum = (1 - Math.cos(angle)) / 2; // 0 (new) -> 1 (full) -> 0
  const waxing = phaseIndex <= 6;
  const fillOpacity = isActive ? 0.56 : 0.3;

  // Crescent / gibbous terminator offset
  const k = Math.cos(angle); // 1 (new) -> 0 (half) -> -1 (full)
  const rx = Math.abs(k) * r;

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>

      {/* Subtle moon disc outline */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={isActive ? 1.15 : 0.7}
        strokeOpacity={isActive ? 0.92 : 0.45}
      />

      {illum > 0.04 ? (
        <g clipPath={`url(#${clipId})`}>
          {illum >= 0.96 ? (
            <circle cx={cx} cy={cy} r={r} fill="currentColor" fillOpacity={fillOpacity} />
          ) : (
            (() => {
              // Half disc on the illuminated side + elliptical bulge/cutout for gibbous vs crescent
              const sweepHalf = waxing ? 1 : 0;
              const halfPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${sweepHalf} ${cx} ${cy + r} Z`;
              const isGibbous = illum > 0.5;
              const ellipseSweep = waxing ? (isGibbous ? 0 : 1) : isGibbous ? 1 : 0;
              const terminatorPath =
                `M ${cx} ${cy - r} ` +
                `A ${r} ${r} 0 0 ${sweepHalf} ${cx} ${cy + r} ` +
                `A ${rx.toFixed(2)} ${r} 0 0 ${ellipseSweep} ${cx} ${cy - r} Z`;
              return (
                <>
                  <path
                    d={rx < 0.4 ? halfPath : terminatorPath}
                    fill="currentColor"
                    fillOpacity={fillOpacity}
                  />
                </>
              );
            })()
          )}
        </g>
      ) : null}

      {isActive ? (
        <circle
          cx={cx}
          cy={cy}
          r={r + 2.6}
          fill="none"
          stroke="currentColor"
          strokeWidth="0.75"
          strokeDasharray="1.6 2.2"
          strokeOpacity="0.78"
        />
      ) : null}
    </g>
  );
}

export function CelestialAstrolabe({
  activeBranchIdx,
  variant = 'cover',
  className = '',
}: CelestialAstrolabeProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const cx = 150;
  const cy = 150;
  const outerR = 136;
  const moonRingR = 116;
  const innerR = 95;
  const moonRadius = variant === 'cover' ? 12.2 : 10.5;

  const isCover = variant === 'cover';
  const rays = Array.from({ length: 24 }, (_, idx) => idx);
  const moons = Array.from({ length: 12 }, (_, idx) => idx);
  const cardinalAngles = [0, 90, 180, 270];
  const intercardinalAngles = [45, 135, 225, 315];

  return (
    <svg
      viewBox="0 0 300 300"
      aria-hidden="true"
      className={className}
      fill="none"
    >
      {/* Faint outer guide ring */}
      <circle
        cx={cx}
        cy={cy}
        r={outerR}
        stroke="currentColor"
        strokeWidth="0.65"
        strokeOpacity="0.34"
      />

      {/* Mid-inner crisp celestial circle */}
      <circle
        cx={cx}
        cy={cy}
        r={innerR}
        stroke="currentColor"
        strokeWidth="0.9"
        strokeOpacity="0.56"
      />

      {/* 24 radial celestial rays */}
      {rays.map((idx) => {
        const deg = idx * 15 - 90;
        const rad = (deg * Math.PI) / 180;
        const isSectorRay = idx % 2 === 0;
        const sectorIdx = Math.floor(idx / 2);
        const isActiveRay =
          typeof activeBranchIdx === 'number' && isSectorRay && sectorIdx === activeBranchIdx;
        const startR = isCover ? 16 : innerR - 4;
        const endR = isSectorRay ? outerR + 6 : outerR;
        return (
          <line
            key={idx}
            x1={(cx + Math.cos(rad) * startR).toFixed(2)}
            y1={(cy + Math.sin(rad) * startR).toFixed(2)}
            x2={(cx + Math.cos(rad) * endR).toFixed(2)}
            y2={(cy + Math.sin(rad) * endR).toFixed(2)}
            stroke="currentColor"
            strokeWidth={isActiveRay ? 1.1 : isSectorRay ? 0.65 : 0.4}
            strokeOpacity={isActiveRay ? 0.85 : isSectorRay ? 0.36 : 0.2}
          />
        );
      })}

      {/* 12 Lunar phases orbiting outer band (aligned to 12 Earthly Branches) */}
      {moons.map((idx) => {
        const deg = idx * 30 - 90 + 15;
        const rad = (deg * Math.PI) / 180;
        const mx = cx + Math.cos(rad) * moonRingR;
        const my = cy + Math.sin(rad) * moonRingR;
        return (
          <LunarPhaseGlyph
            key={idx}
            cx={mx}
            cy={my}
            r={moonRadius}
            phaseIndex={idx}
            isActive={activeBranchIdx === idx}
            clipPrefix={uid}
          />
        );
      })}

      {/* 4 Cardinal 8-point stars on the inner ring */}
      {cardinalAngles.map((deg) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        const sx = cx + Math.cos(rad) * innerR;
        const sy = cy + Math.sin(rad) * innerR;
        return (
          <path
            key={deg}
            d={buildStarburstPath(sx, sy, 10.5, 6.4, 2.2, 4)}
            fill="currentColor"
            fillOpacity="0.88"
          />
        );
      })}

      {/* 4 Intercardinal double-ring nodes */}
      {intercardinalAngles.map((deg) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        const nx = cx + Math.cos(rad) * innerR;
        const ny = cy + Math.sin(rad) * innerR;
        return (
          <g key={deg}>
            <circle
              cx={nx}
              cy={ny}
              r="4.2"
              stroke="currentColor"
              strokeWidth="0.95"
              strokeOpacity="0.72"
            />
            <circle cx={nx} cy={ny} r="2.1" fill="currentColor" fillOpacity="0.78" />
          </g>
        );
      })}

      {/* Scattered celestial star dust */}
      {STAR_SPECKS.map(([sx, sy, sr], idx) => (
        <circle
          key={idx}
          cx={sx}
          cy={sy}
          r={sr}
          fill="currentColor"
          fillOpacity="0.45"
        />
      ))}

      {/* Central multi-point compass starburst (cover variant only so inner medallion artwork stays clear) */}
      {isCover ? (
        <g>
          <path
            d={buildStarburstPath(cx, cy, 42, 26, 7.5, 8)}
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="0.7"
            strokeOpacity="0.58"
          />
          <path
            d={buildStarburstPath(cx, cy, 24, 15, 4.2, 4)}
            fill="currentColor"
            fillOpacity="0.34"
          />
        </g>
      ) : null}
    </svg>
  );
}
