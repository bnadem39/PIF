import React, { forwardRef } from 'react';

/**
 * RedArrowVisual
 * Flèche baissière rouge (↘) inclinée à -45° derrière le blason.
 * Préserve sa couleur cramoisie lumineuse, sa forme et ses proportions d'origine.
 */
const RedArrowVisual = forwardRef(function RedArrowVisual(
  { idPrefix = 'red', className = '', showTrail = false },
  ref
) {
  const glowId = `${idPrefix}-bearGlow`;
  const gradId = `${idPrefix}-bearArrowGrad`;
  const trailId = `${idPrefix}-bearTrailGrad`;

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

        <linearGradient id={gradId} x1="20" y1="20" x2="180" y2="180" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF8A80" />
          <stop offset="30%" stopColor="#FF3D57" />
          <stop offset="100%" stopColor="#B71C1C" />
        </linearGradient>

        <linearGradient id={trailId} x1="0" y1="0" x2="174" y2="174" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF3D57" stopOpacity="0" />
          <stop offset="65%" stopColor="#FF3D57" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#FF8A80" stopOpacity="0.8" />
        </linearGradient>
      </defs>

      {/* Traînée directionnelle cramoisie (activée pendant la transition) */}
      {showTrail && (
        <line
          className="arrow-light-trail"
          x1="-40"
          y1="-40"
          x2="160"
          y2="160"
          stroke={`url(#${trailId})`}
          strokeWidth="8"
          strokeLinecap="round"
          opacity="0"
        />
      )}

      {/* Flèche Baissière ↘ (Haut-gauche vers Bas-droit) */}
      <g filter={`url(#${glowId})`}>
        {/* Hampe */}
        <line
          x1="38"
          y1="38"
          x2="168"
          y2="168"
          stroke={`url(#${gradId})`}
          strokeWidth="5"
          strokeLinecap="round"
        />
        {/* Empennage haut-gauche */}
        <path
          d="M32 26 L22 36 M38 32 L28 42"
          stroke="#FF3D57"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Pointe de flèche bas-droit */}
        <polygon
          points="174,174 165,142 142,165"
          fill="#FF3D57"
          stroke="#FF8A80"
          strokeWidth="1.5"
        />
      </g>
    </svg>
  );
});

export default RedArrowVisual;

