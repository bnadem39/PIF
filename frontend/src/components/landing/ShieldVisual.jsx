import React, { forwardRef } from 'react';

/**
 * ShieldVisual
 * Bouclier / Blason métallique doré original de PIF Trading Arena.
 * Préserve exactement la bordure or, le corps bleu nuit/acier sombre,
 * les rivets et l'emblème central (taureau boursier & chandelier).
 */
const ShieldVisual = forwardRef(function ShieldVisual(
  { idPrefix = 'shield', className = '', showSheen = false },
  ref
) {
  const goldId = `${idPrefix}-GoldBorder`;
  const bodyId = `${idPrefix}-BodyMetal`;
  const bevelId = `${idPrefix}-InnerBevel`;
  const sheenId = `${idPrefix}-SheenGrad`;
  const clipId = `${idPrefix}-Clip`;

  return (
    <svg
      ref={ref}
      className={`relative z-10 w-24 h-28 sm:w-32 sm:h-36 drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)] ${className}`}
      viewBox="0 0 100 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ willChange: 'transform, filter, opacity' }}
    >
      <defs>
        {/* Dégradé bordure or métallique */}
        <linearGradient id={goldId} x1="0" y1="0" x2="100" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5C242" />
          <stop offset="25%" stopColor="#FFF3B0" />
          <stop offset="50%" stopColor="#C99420" />
          <stop offset="75%" stopColor="#FFE082" />
          <stop offset="100%" stopColor="#8D6305" />
        </linearGradient>

        {/* Dégradé corps de blindage acier sombre / bleu nuit */}
        <linearGradient id={bodyId} x1="50" y1="5" x2="50" y2="115" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="45%" stopColor="#0B1120" />
          <stop offset="85%" stopColor="#080C14" />
          <stop offset="100%" stopColor="#020408" />
        </linearGradient>

        {/* Dégradé intérieur biseauté */}
        <linearGradient id={bevelId} x1="15" y1="15" x2="85" y2="105" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(245, 194, 66, 0.45)" />
          <stop offset="50%" stopColor="rgba(15, 23, 42, 0.9)" />
          <stop offset="100%" stopColor="rgba(0, 0, 0, 0.95)" />
        </linearGradient>

        {/* Reflet métallique subtil */}
        <linearGradient id={sheenId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="rgba(255, 243, 176, 0)" />
          <stop offset="45%" stopColor="rgba(255, 243, 176, 0.16)" />
          <stop offset="55%" stopColor="rgba(255, 255, 255, 0.24)" />
          <stop offset="100%" stopColor="rgba(255, 243, 176, 0)" />
        </linearGradient>

        <clipPath id={clipId}>
          <path
            d="M 50 6
               C 65 6, 85 12, 92 20
               C 92 48, 88 84, 50 114
               C 12 84, 8 48, 8 20
               C 15 12, 35 6, 50 6 Z"
          />
        </clipPath>
      </defs>

      {/* Forme extérieure du bouclier gothique / médiéval */}
      <path
        d="M 50 6
           C 65 6, 85 12, 92 20
           C 92 48, 88 84, 50 114
           C 12 84, 8 48, 8 20
           C 15 12, 35 6, 50 6 Z"
        fill={`url(#${bodyId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="3"
      />

      {/* Liseré interne en relief */}
      <path
        d="M 50 12
           C 63 12, 79 17, 85 24
           C 85 48, 81 78, 50 104
           C 19 78, 15 48, 15 24
           C 21 17, 37 12, 50 12 Z"
        fill={`url(#${bevelId})`}
        stroke="rgba(245, 194, 66, 0.3)"
        strokeWidth="1.2"
      />

      {/* Reflet métallique animable (optionnel, masqué au bouclier) */}
      {showSheen && (
        <g clipPath={`url(#${clipId})`}>
          <rect
            className="shield-metallic-sheen"
            x="-90"
            y="-10"
            width="60"
            height="150"
            fill={`url(#${sheenId})`}
            transform="rotate(24 50 60)"
          />
        </g>
      )}

      {/* Rivets métalliques aux coins du blason */}
      <circle cx="16" cy="24" r="1.5" fill="#FFE082" stroke="#5D4037" strokeWidth="0.5" />
      <circle cx="84" cy="24" r="1.5" fill="#FFE082" stroke="#5D4037" strokeWidth="0.5" />
      <circle cx="50" cy="10" r="1.5" fill="#FFE082" stroke="#5D4037" strokeWidth="0.5" />
      <circle cx="50" cy="106" r="1.5" fill="#FFE082" stroke="#5D4037" strokeWidth="0.5" />

      {/* Emblème central : Taureau boursier & Chandelier stylisé */}
      <g id={`${idPrefix}-emblem`} transform="translate(26, 32)">
        {/* Cornes haussières orientées vers le haut */}
        <path
          d="M 6 12 C 3 4, 10 -2, 16 2 C 18 5, 18 10, 16 14 Z"
          fill={`url(#${goldId})`}
        />
        <path
          d="M 42 12 C 45 4, 38 -2, 32 2 C 30 5, 30 10, 32 14 Z"
          fill={`url(#${goldId})`}
        />

        {/* Front et museau métallique puissant */}
        <path
          d="M 16 10 L 32 10 L 30 24 L 24 32 L 18 24 Z"
          fill="#1E293B"
          stroke="#F5C242"
          strokeWidth="1.5"
        />

        {/* Yeux néon déterminés */}
        <circle cx="20" cy="18" r="1.8" fill="#00E676" />
        <circle cx="28" cy="18" r="1.8" fill="#00E676" />

        {/* Chandelier japonais d'or au cœur du front */}
        <line x1="24" y1="8" x2="24" y2="22" stroke="#F5C242" strokeWidth="1.2" />
        <rect x="22" y="11" width="4" height="8" rx="0.8" fill="#F5C242" stroke="#FFE082" strokeWidth="0.6" />
      </g>
    </svg>
  );
});

export default ShieldVisual;

