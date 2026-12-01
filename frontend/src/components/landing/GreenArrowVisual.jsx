import React, { forwardRef } from 'react';

/**
 * GreenArrowVisual
 * Flèche haussière verte (↗) inclinée à 45° derrière le blason.
 * Préserve sa couleur émeraude lumineuse, sa forme et ses proportions d'origine.
 */
const GreenArrowVisual = forwardRef(function GreenArrowVisual(
  { idPrefix = 'green', className = '', showTrail = false },
  ref
) {
  const glowId = `${idPrefix}-bullGlow`;
  const gradId = `${idPrefix}-bullArrowGrad`;
  const trailId = `${idPrefix}-bullTrailGrad`;

  return (
    <svg
      ref={ref}
      className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-44 h-44 sm:w-56 sm:h-56 pointer-events-none drop-shadow-2xl overflow-visible ${className}`}
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ willChange: 'transform, filter, opacity' }}
    >
      <defs>
        <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.5" result="glow" />
          <feMerge>
            <feMergeNode in="glow" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        <linearGradient id={gradId} x1="20" y1="180" x2="180" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#007E33" />
          <stop offset="70%" stopColor="#00E676" />
          <stop offset="100%" stopColor="#B9F6CA" />
        </linearGradient>

        <linearGradient id={trailId} x1="0" y1="200" x2="174" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00E676" stopOpacity="0" />
          <stop offset="65%" stopColor="#00E676" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#B9F6CA" stopOpacity="0.8" />
        </linearGradient>
      </defs>

      {/* Traînée directionnelle émeraude (activée pendant la transition) */}
      {showTrail && (
        <line
          className="arrow-light-trail"
          x1="-40"
          y1="240"
          x2="160"
          y2="40"
          stroke={`url(#${trailId})`}
          strokeWidth="8"
          strokeLinecap="round"
          opacity="0"
        />
      )}

      {/* Flèche Haussière ↗ (Bas-gauche vers Haut-droit) */}
      <g filter={`url(#${glowId})`}>
        {/* Hampe */}
        <line
          x1="32"
          y1="168"
          x2="162"
          y2="38"
          stroke={`url(#${gradId})`}
          strokeWidth="5"
          strokeLinecap="round"
        />
        {/* Empennage bas-gauche */}
        <path
          d="M26 160 L38 174 M22 168 L32 178"
          stroke="#00E676"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Pointe de flèche haut-droit */}
        <polygon
          points="174,26 142,35 165,58"
          fill="#00E676"
          stroke="#B9F6CA"
          strokeWidth="1.5"
        />
      </g>
    </svg>
  );
});

export default GreenArrowVisual;

