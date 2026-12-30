import { useId } from 'react';

interface CelestialAstrolabeProps {
  /** Active Earthly Branch index (0 = 子, 1 = 丑, ..., 11 = 亥) */
  activeBranchIdx?: number;
  /** Astronomical lunar phase index (0 = 朔/new, 3 = 上弦, 6 = 望/full, 9 = 下弦, ..., 11) */
  lunarPhaseIdx?: number;
  /** Continuous 24-hour true solar dial angle aligned to the 12-branch ring */
  solarDialDeg?: number;
  /** Sun ecliptic longitude in degrees (0°..360°) */
  eclipticLonDeg?: number;
  /** Second-hand sweep angle in degrees (0°..360°) for subtle outer cursor bead */
  secondSweepDeg?: number;
  /** Exact leather-embossed outer groove radius mapped into viewBox 300x300 units */
  embossedOuterR?: number;
  /** Exact leather-embossed inner groove radius mapped into viewBox 300x300 units */
  embossedInnerR?: number;
  /** 'cover' rotates slowly with concentric embossed bezel; 'medallion' frames the inner plate */
  variant?: 'cover' | 'medallion';
  className?: string;
}

const STAR_SPECKS: Array<[number, number, number]> = [
  [36, 86, 1.05],
  [82, 34, 1.1],
  [218, 34, 1.0],
  [264, 86, 1.15],
  [268, 214, 1.05],
  [216, 266, 1.1],
  [84, 266, 1.05],
  [32, 214, 1.0],
  [112, 74, 0.85],
  [188, 74, 0.85],
  [226, 122, 0.85],
  [226, 178, 0.85],
  [188, 226, 0.85],
  [112, 226, 0.85],
  [74, 178, 0.85],
  [74, 122, 0.85],
];

/**
 * Renders an elongated diamond starburst path matching the celestial dial motif.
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
 * Computes an SVG arc path centered at (cx, cy), measured clockwise from 12 o'clock (0 deg).
 */
function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const sRad = ((startDeg - 90) * Math.PI) / 180;
  const eRad = ((endDeg - 90) * Math.PI) / 180;
  const sx = cx + Math.cos(sRad) * r;
  const sy = cy + Math.sin(sRad) * r;
  const ex = cx + Math.cos(eRad) * r;
  const ey = cy + Math.sin(eRad) * r;
  const sweep = endDeg - startDeg;
  const largeArc = Math.abs(sweep) > 180 ? 1 : 0;
  const dir = sweep >= 0 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} ${dir} ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

/**
 * Renders each of the 12 lunar phases along the outer ring.
 * The active lunar phase stays restrained in the dial's cool moonlight palette,
 * surrounded by a soft luminous radial glow projection (native SVG gradient —
 * no CSS filter: drop-shadow — so mobile pinch-zoom stays crisp).
 */
function LunarPhaseGlyph({
  cx,
  cy,
  r,
  phaseIndex,
  isActiveMoon,
  isCover,
  clipPrefix,
  haloGradId,
}: {
  cx: number;
  cy: number;
  r: number;
  phaseIndex: number;
  isActiveMoon: boolean;
  isCover: boolean;
  clipPrefix: string;
  haloGradId: string;
}) {
  const clipId = `${clipPrefix}-moon-${phaseIndex}`;
  const angle = (phaseIndex / 12) * Math.PI * 2;
  const illum = (1 - Math.cos(angle)) / 2; // 0 (new) -> 1 (full) -> 0
  const waxing = phaseIndex <= 6;
  const k = Math.cos(angle);
  const rx = Math.abs(k) * r;

  // Restrained monochrome moonlight tint for the active phase (subdued glow)
  const litColor = isCover ? '#cdd9ec' : '#8d744a';
  const fillOpacity = isActiveMoon ? (isCover ? 0.54 : 0.44) : 0.24;

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>

      {/* Subtle moonlight halo projected around the active phase */}
      {isActiveMoon ? (
        <>
          <circle cx={cx} cy={cy} r={r * 2.0} fill={`url(#${haloGradId})`} />
          <circle
            cx={cx}
            cy={cy}
            r={r + 1.2}
            fill="none"
            stroke={litColor}
            strokeWidth="1.2"
            strokeOpacity={isCover ? 0.12 : 0.1}
          />
        </>
      ) : null}

      {/* Moon disc outline */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={isActiveMoon && illum <= 0.04 ? litColor : 'none'}
        fillOpacity={isActiveMoon && illum <= 0.04 ? 0.1 : 0}
        stroke={isActiveMoon ? litColor : 'currentColor'}
        strokeWidth={isActiveMoon ? 0.9 : 0.68}
        strokeOpacity={isActiveMoon ? (isCover ? 0.68 : 0.62) : 0.42}
      />

      {/* Illuminated crescent / quarter / gibbous / full lunar face */}
      {illum > 0.04 ? (
        <g clipPath={`url(#${clipId})`}>
          {illum >= 0.96 ? (
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill={isActiveMoon ? litColor : 'currentColor'}
              fillOpacity={fillOpacity}
            />
          ) : (
            (() => {
              const sweepHalf = waxing ? 1 : 0;
              const halfPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${sweepHalf} ${cx} ${cy + r} Z`;
              const isGibbous = illum > 0.5;
              const ellipseSweep = waxing ? (isGibbous ? 0 : 1) : isGibbous ? 1 : 0;
              const terminatorPath =
                `M ${cx} ${cy - r} ` +
                `A ${r} ${r} 0 0 ${sweepHalf} ${cx} ${cy + r} ` +
                `A ${rx.toFixed(2)} ${r} 0 0 ${ellipseSweep} ${cx} ${cy - r} Z`;
              return (
                <path
                  d={rx < 0.4 ? halfPath : terminatorPath}
                  fill={isActiveMoon ? litColor : 'currentColor'}
                  fillOpacity={fillOpacity}
                />
              );
            })()
          )}
        </g>
      ) : null}
    </g>
  );
}

export function CelestialAstrolabe({
  activeBranchIdx,
  lunarPhaseIdx,
  solarDialDeg,
  eclipticLonDeg,
  secondSweepDeg,
  embossedOuterR,
  embossedInnerR,
  variant = 'cover',
  className = '',
}: CelestialAstrolabeProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const haloGradId = `${uid}-moon-halo`;

  const cx = 150;
  const cy = 150;
  const outerR = 136;
  const moonRingR = 116;
  const innerR = 95;
  const moonRadius = variant === 'cover' ? 11.4 : 10.2;

  const isCover = variant === 'cover';
  const rays = Array.from({ length: 24 }, (_, idx) => idx);
  const ticks = Array.from({ length: 60 }, (_, idx) => idx);
  const moons = Array.from({ length: 12 }, (_, idx) => idx);
  const cardinalAngles = [0, 90, 180, 270];
  const intercardinalAngles = [45, 135, 225, 315];

  const litMoonIdx = typeof lunarPhaseIdx === 'number' ? lunarPhaseIdx : activeBranchIdx;
  const handColor = isCover ? '#cdd9ec' : '#8d744a';
  const hasEmbossedBezel =
    isCover &&
    typeof embossedOuterR === 'number' &&
    embossedOuterR > 24 &&
    embossedOuterR < innerR - 6;

  return (
    <svg
      viewBox="0 0 300 300"
      aria-hidden="true"
      className={`${className}${isCover ? ' astrolabe-spin' : ''}`}
      fill="none"
    >
      <defs>
        <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
          <stop
            offset="0%"
            stopColor={isCover ? '#cfdcf2' : '#c09d62'}
            stopOpacity={isCover ? 0.2 : 0.16}
          />
          <stop
            offset="44%"
            stopColor={isCover ? '#a5badd' : '#b28e54'}
            stopOpacity={isCover ? 0.08 : 0.06}
          />
          <stop
            offset="76%"
            stopColor={isCover ? '#8ca5cf' : '#b28e54'}
            stopOpacity={isCover ? 0.02 : 0.02}
          />
          <stop offset="100%" stopColor={isCover ? '#8ca5cf' : '#b28e54'} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Subtle outer dial graduation ring (60 fine watchmaker ticks) */}
      {isCover ? (
        <g>
          {ticks.map((idx) => {
            const isMajor = idx % 5 === 0;
            const deg = idx * 6 - 90;
            const rad = (deg * Math.PI) / 180;
            const tStart = isMajor ? outerR - 2.4 : outerR - 0.8;
            const tEnd = isMajor ? outerR + 3.0 : outerR + 1.5;
            return (
              <line
                key={idx}
                x1={(cx + Math.cos(rad) * tStart).toFixed(2)}
                y1={(cy + Math.sin(rad) * tStart).toFixed(2)}
                x2={(cx + Math.cos(rad) * tEnd).toFixed(2)}
                y2={(cy + Math.sin(rad) * tEnd).toFixed(2)}
                stroke="currentColor"
                strokeWidth={isMajor ? 0.7 : 0.4}
                strokeOpacity={isMajor ? 0.46 : 0.22}
              />
            );
          })}
        </g>
      ) : null}

      {/* Outer guide rings */}
      <circle
        cx={cx}
        cy={cy}
        r={outerR}
        stroke="currentColor"
        strokeWidth="0.65"
        strokeOpacity="0.34"
      />
      {isCover ? (
        <circle
          cx={cx}
          cy={cy}
          r={outerR + 4.5}
          stroke="currentColor"
          strokeWidth="0.4"
          strokeOpacity="0.18"
        />
      ) : null}

      {/* Mid-inner crisp celestial circle */}
      <circle
        cx={cx}
        cy={cy}
        r={innerR}
        stroke="currentColor"
        strokeWidth="0.9"
        strokeOpacity="0.54"
      />

      {/* Concentric inner bezel rings matched pixel-for-pixel to the leather embossed circle */}
      {hasEmbossedBezel ? (
        <g>
          <circle
            cx={cx}
            cy={cy}
            r={embossedOuterR}
            stroke="currentColor"
            strokeWidth="0.75"
            strokeOpacity="0.4"
          />
          {typeof embossedInnerR === 'number' && embossedInnerR > 16 ? (
            <circle
              cx={cx}
              cy={cy}
              r={embossedInnerR}
              stroke="currentColor"
              strokeWidth="0.55"
              strokeOpacity="0.26"
              strokeDasharray="1.8 3.2"
            />
          ) : null}
        </g>
      ) : null}

      {/* 24 radial celestial rays */}
      {rays.map((idx) => {
        const deg = idx * 15 - 90;
        const rad = (deg * Math.PI) / 180;
        const isSectorRay = idx % 2 === 0;
        const sectorIdx = Math.floor(idx / 2);
        const isActiveRay =
          typeof activeBranchIdx === 'number' && isSectorRay && sectorIdx === activeBranchIdx;
        const startR = isCover ? (hasEmbossedBezel ? embossedOuterR! : 64) : innerR - 4;
        const endR = isSectorRay ? outerR + 5.5 : outerR;
        return (
          <line
            key={idx}
            x1={(cx + Math.cos(rad) * startR).toFixed(2)}
            y1={(cy + Math.sin(rad) * startR).toFixed(2)}
            x2={(cx + Math.cos(rad) * endR).toFixed(2)}
            y2={(cy + Math.sin(rad) * endR).toFixed(2)}
            stroke="currentColor"
            strokeWidth={isActiveRay ? 0.95 : isSectorRay ? 0.6 : 0.35}
            strokeOpacity={isActiveRay ? 0.72 : isSectorRay ? 0.32 : 0.18}
          />
        );
      })}

      {/* 12 Lunar phases orbiting outer band */}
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
            isActiveMoon={litMoonIdx === idx}
            isCover={isCover}
            clipPrefix={uid}
            haloGradId={haloGradId}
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
            d={buildStarburstPath(sx, sy, 9.2, 5.6, 2.0, 4)}
            fill="currentColor"
            fillOpacity="0.76"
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
              r="3.8"
              stroke="currentColor"
              strokeWidth="0.9"
              strokeOpacity="0.64"
            />
            <circle cx={nx} cy={ny} r="1.8" fill="currentColor" fillOpacity="0.7" />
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
          fillOpacity="0.38"
        />
      ))}

      {/* Quiet concentric inner starburst (cover only, very low opacity so question text stays dominant) */}
      {isCover ? (
        <g>
          <path
            d={buildStarburstPath(cx, cy, 40, 24, 7.0, 8)}
            fill="currentColor"
            fillOpacity="0.1"
            stroke="currentColor"
            strokeWidth="0.55"
            strokeOpacity="0.28"
          />
          <path
            d={buildStarburstPath(cx, cy, 22, 14, 3.8, 4)}
            fill="currentColor"
            fillOpacity="0.16"
          />
        </g>
      ) : null}

      {/* ─── RESTRAINED MONOCHROME POINTERS & OUTER CURSOR ─── */}

      {/* Secondary hand: Sun ecliptic longitude marker gliding on the inner ring */}
      {typeof eclipticLonDeg === 'number' ? (
        <g transform={`rotate(${eclipticLonDeg.toFixed(2)} ${cx} ${cy})`}>
          {isCover ? (
            <line
              x1={cx}
              y1={cy - (hasEmbossedBezel ? embossedOuterR! : 58)}
              x2={cx}
              y2={cy - innerR + 4}
              stroke={handColor}
              strokeWidth="0.55"
              strokeOpacity="0.34"
            />
          ) : null}
          <circle
            cx={cx}
            cy={cy - innerR}
            r="3"
            fill={isCover ? '#0d1523' : '#f6f1e4'}
            stroke={handColor}
            strokeWidth="0.8"
            strokeOpacity={isCover ? 0.52 : 0.48}
          />
          <circle
            cx={cx}
            cy={cy - innerR}
            r="1.05"
            fill={handColor}
            fillOpacity={isCover ? 0.56 : 0.52}
          />
        </g>
      ) : null}

      {/* Primary hand: True solar hour needle aligned softly to the 12-branch ring */}
      {typeof solarDialDeg === 'number' ? (
        <g transform={`rotate(${solarDialDeg.toFixed(2)} ${cx} ${cy})`}>
          {isCover ? (
            <line
              x1={cx}
              y1={cy + 28}
              x2={cx}
              y2={cy - (hasEmbossedBezel ? embossedOuterR! : 56)}
              stroke={handColor}
              strokeWidth="0.5"
              strokeOpacity="0.13"
              strokeDasharray="2 3"
            />
          ) : null}
          <line
            x1={cx}
            y1={cy - (isCover ? (hasEmbossedBezel ? embossedOuterR! : 58) : innerR - 6)}
            x2={cx}
            y2={cy - (outerR + 2)}
            stroke={handColor}
            strokeWidth="0.85"
            strokeOpacity={isCover ? 0.52 : 0.48}
          />
          <polygon
            points={`${cx},${cy - 103} ${cx + 2.3},${cy - 99.5} ${cx},${cy - 96} ${cx - 2.3},${cy - 99.5}`}
            fill={isCover ? '#0e1624' : '#f6f1e4'}
            stroke={handColor}
            strokeWidth="0.75"
            strokeOpacity={isCover ? 0.56 : 0.5}
          />
          <polygon
            points={`${cx},${cy - (outerR + 5.5)} ${cx + 1.9},${cy - (outerR - 0.5)} ${cx},${cy - (outerR + 1.5)} ${cx - 1.9},${cy - (outerR - 0.5)}`}
            fill={handColor}
            fillOpacity={isCover ? 0.6 : 0.54}
          />
          {isCover ? (
            <line
              x1={cx}
              y1={cy + 101}
              x2={cx}
              y2={cy + outerR - 4}
              stroke={handColor}
              strokeWidth="0.55"
              strokeOpacity="0.2"
            />
          ) : null}
        </g>
      ) : null}

      {/* Outer-rim 60s cursor bead with whisper-soft trailing arc */}
      {isCover && typeof secondSweepDeg === 'number' ? (
        <g transform={`rotate(${secondSweepDeg.toFixed(2)} ${cx} ${cy})`}>
          <path
            d={describeArc(cx, cy, outerR + 4.5, -16, 0)}
            stroke={handColor}
            strokeWidth="0.75"
            strokeOpacity="0.28"
            strokeLinecap="round"
          />
          <circle
            cx={cx}
            cy={cy - (outerR + 4.5)}
            r="1.6"
            fill={handColor}
            fillOpacity="0.62"
          />
        </g>
      ) : null}
    </svg>
  );
}
