import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import ShieldVisual from './ShieldVisual';
import GreenArrowVisual from './GreenArrowVisual';
import RedArrowVisual from './RedArrowVisual';
import useReducedMotion from '../../hooks/useReducedMotion';

/**
 * Shield
 * Composition financière centrale originale de PIF Trading Arena :
 * - Bouclier métallique doré et bleu nuit avec emblème taureau & chandelier.
 * - Flèche haussière verte (↗) et flèche baissière rouge (↘) croisées derrière.
 *
 * Anime l'état de repos (Idle) de manière fluide et élégante via GSAP,
 * tout en respectant `prefers-reduced-motion`.
 */
export default function Shield({ className = '', isTransitioning = false }) {
  const rootRef = useRef(null);
  const shieldRef = useRef(null);
  const greenArrowRef = useRef(null);
  const redArrowRef = useRef(null);
  const auraRef = useRef(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion || isTransitioning) return;

    const ctx = gsap.context(() => {
      // 1. Bouclier : lévitation très subtile + variation d'échelle imperceptible
      if (shieldRef.current) {
        gsap.to(shieldRef.current, {
          y: -3.5,
          scale: 1.018,
          duration: 3.2,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true
        });

        // Reflet métallique diagonal périodique sur le bouclier
        const sheen = shieldRef.current.querySelector('.shield-metallic-sheen');
        if (sheen) {
          gsap.fromTo(
            sheen,
            { attr: { x: -80 } },
            {
              attr: { x: 170 },
              duration: 1.5,
              ease: 'power1.inOut',
              repeat: -1,
              repeatDelay: 3.6
            }
          );
        }
      }

      // 2. Halo d'illumination dorée respirant doucement derrière le bouclier
      if (auraRef.current) {
        gsap.set(auraRef.current, { xPercent: -50, yPercent: -50 });
        gsap.to(auraRef.current, {
          opacity: 0.55,
          scale: 1.06,
          duration: 3.2,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true
        });
      }
      // Les flèches verte et rouge restent fixes au repos et ne s'animent
      // qu'au déclenchement de la transition après clic sur "ENTRER DANS L'ARÈNE".
    }, rootRef);

    return () => ctx.revert();
  }, [reducedMotion, isTransitioning]);

  return (
    <div
      ref={rootRef}
      id="shield-centerpiece"
      className={`relative flex items-center justify-center select-none transition-opacity duration-150 ${
        isTransitioning ? 'opacity-0 pointer-events-none' : 'opacity-100'
      } ${className}`}
      aria-label="Blason PIF Trading Arena"
    >
      {/* Halo doré subtil et respirant */}
      <div
        ref={auraRef}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-36 h-36 sm:w-48 sm:h-48 rounded-full blur-2xl opacity-30 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(245,194,66,0.42) 0%, rgba(16,185,129,0.16) 50%, transparent 78%)',
          willChange: 'transform, opacity'
        }}
      />

      {/* 1. Flèches croisées derrière le blason */}
      <GreenArrowVisual ref={greenArrowRef} idPrefix="idle-green" />
      <RedArrowVisual ref={redArrowRef} idPrefix="idle-red" />

      {/* 2. Bouclier métallique doré central */}
      <ShieldVisual ref={shieldRef} idPrefix="idle-shield" showSheen />
    </div>
  );
}
