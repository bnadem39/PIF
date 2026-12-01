import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import ShieldVisual from './ShieldVisual';
import GreenArrowVisual from './GreenArrowVisual';
import RedArrowVisual from './RedArrowVisual';

// Particules financières subtiles et ordonnées autour du blason (or, émeraude, cramoisi, cyan)
const FINANCIAL_PARTICLES = [
  { id: 1, angle: -45, dist: 92, size: 4, color: '#00E676' },
  { id: 2, angle: 45, dist: 92, size: 4, color: '#FF3D57' },
  { id: 3, angle: -135, dist: 86, size: 3.5, color: '#F5C242' },
  { id: 4, angle: 135, dist: 86, size: 3.5, color: '#22D3EE' },
  { id: 5, angle: -90, dist: 98, size: 4, color: '#F5C242' },
  { id: 6, angle: 90, dist: 98, size: 3.5, color: '#F5C242' },
  { id: 7, angle: 0, dist: 102, size: 3.5, color: '#22D3EE' },
  { id: 8, angle: 180, dist: 102, size: 3.5, color: '#22D3EE' },
  { id: 9, angle: -22, dist: 112, size: 3, color: '#00E676' },
  { id: 10, angle: 22, dist: 112, size: 3, color: '#FF3D57' },
  { id: 11, angle: -68, dist: 108, size: 3, color: '#F5C242' },
  { id: 12, angle: 68, dist: 108, size: 3, color: '#F5C242' }
];

/**
 * ShieldTransition
 * Pont visuel cinématographique en 5 étapes (0 -> 3500 ms) reliant la Landing Page au Lobby.
 * Orchestre le bouclier doré original et les deux flèches directionnelles (verte & rouge)
 * comme une composition financière unifiée sans rupture lors du changement de route.
 */
export default function ShieldTransition({
  isActive,
  initialRect,
  onStageChange,
  onMidpoint,
  onComplete,
  reducedMotion = false
}) {
  const backdropRef = useRef(null);
  const compositionRef = useRef(null);
  const shieldRef = useRef(null);
  const greenArrowRef = useRef(null);
  const redArrowRef = useRef(null);
  const auraRef = useRef(null);
  const particlesRef = useRef(null);
  const sweepRef = useRef(null);

  // Refs stables pour éviter de redémarrer la timeline lors du changement de route
  const onStageChangeRef = useRef(onStageChange);
  const onMidpointRef = useRef(onMidpoint);
  const onCompleteRef = useRef(onComplete);
  const initialRectRef = useRef(initialRect);

  useEffect(() => {
    onStageChangeRef.current = onStageChange;
    onMidpointRef.current = onMidpoint;
    onCompleteRef.current = onComplete;
  }, [onStageChange, onMidpoint, onComplete]);

  useEffect(() => {
    if (initialRect) {
      initialRectRef.current = initialRect;
    }
  }, [initialRect]);

  useEffect(() => {
    if (!isActive) return;

    const backdrop = backdropRef.current;
    const composition = compositionRef.current;
    const shield = shieldRef.current;
    const greenArrow = greenArrowRef.current;
    const redArrow = redArrowRef.current;
    const aura = auraRef.current;
    const particlesWrap = particlesRef.current;
    const sweep = sweepRef.current;

    if (!composition || !backdrop) return;

    // Mode accessibilité : fondu court et simplifié
    if (reducedMotion) {
      if (onStageChangeRef.current) onStageChangeRef.current('ARENA_REVEAL');
      if (onMidpointRef.current) onMidpointRef.current();
      gsap.set(composition, { opacity: 0 });
      gsap.fromTo(
        backdrop,
        { opacity: 0.75 },
        {
          opacity: 0,
          duration: 0.3,
          ease: 'power2.out',
          onComplete: () => {
            if (onStageChangeRef.current) onStageChangeRef.current('COMPLETED');
            if (onCompleteRef.current) onCompleteRef.current();
          }
        }
      );
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxDim = Math.max(vw, vh);

    const initR = initialRectRef.current;
    const startW = initR ? initR.width : 128;
    const startH = initR ? initR.height : 144;
    const startX = initR ? initR.left + initR.width / 2 : vw / 2;
    const startY = initR ? initR.top + initR.height / 2 : vh / 2;

    // Zoom final proportionnel à l'écran pour dépasser les bords du viewport
    const zoomScale = Math.max(9.5, (maxDim / Math.max(startW, 120)) * 1.45);

    const ctx = gsap.context(() => {
      // Positionnement initial exact sur le motif de la Landing Page
      gsap.set(composition, {
        x: startX - startW / 2,
        y: startY - startH / 2,
        width: startW,
        height: startH,
        scale: 1,
        opacity: 1,
        perspective: 900,
        transformOrigin: '50% 50%'
      });

      gsap.set(backdrop, { opacity: 0 });
      if (aura) gsap.set(aura, { xPercent: -50, yPercent: -50, opacity: 0.35, scale: 1 });
      if (greenArrow) gsap.set(greenArrow, { xPercent: -50, yPercent: -50, x: 0, y: 0, rotation: 0, scale: 1 });
      if (redArrow) gsap.set(redArrow, { xPercent: -50, yPercent: -50, x: 0, y: 0, rotation: 0, scale: 1 });
      if (sweep) gsap.set(sweep, { xPercent: -120, opacity: 0 });

      const tl = gsap.timeline();

      // ─────────────────────────────────────────────────────────────────
      // STAGE A — MARKET ACTIVATION (0–500 ms)
      // ─────────────────────────────────────────────────────────────────
      tl.add(() => {
        if (onStageChangeRef.current) onStageChangeRef.current('ACTIVATING');
      }, 0);

      // Le bouclier s'illumine progressivement
      if (shield) {
        tl.to(
          shield,
          {
            filter: 'drop-shadow(0 0 22px rgba(245,194,66,0.85)) brightness(1.16)',
            scale: 1.05,
            duration: 0.5,
            ease: 'power2.out'
          },
          0
        );
      }

      if (aura) {
        tl.to(
          aura,
          {
            opacity: 0.78,
            scale: 1.35,
            duration: 0.5,
            ease: 'power2.out'
          },
          0
        );
      }

      // Les flèches accélèrent légèrement le long de leurs axes
      if (greenArrow) {
        tl.to(
          greenArrow,
          {
            x: 10,
            y: -10,
            scale: 1.05,
            filter: 'drop-shadow(0 0 14px rgba(0,230,118,0.85))',
            duration: 0.5,
            ease: 'power2.out'
          },
          0
        );
      }
      if (redArrow) {
        tl.to(
          redArrow,
          {
            x: 10,
            y: 10,
            scale: 1.05,
            filter: 'drop-shadow(0 0 14px rgba(255,61,87,0.85))',
            duration: 0.5,
            ease: 'power2.out'
          },
          0
        );
      }

      // Apparition des petites particules financières ordonnées
      if (particlesWrap) {
        const dots = particlesWrap.querySelectorAll('.fin-particle');
        tl.fromTo(
          dots,
          { opacity: 0, scale: 0.3 },
          {
            opacity: 0.9,
            scale: 1,
            duration: 0.45,
            stagger: 0.02,
            ease: 'power2.out'
          },
          0.05
        );
      }

      // Les chandeliers d'arrière-plan s'activent subtilement
      const candles = document.getElementById('giantCandlesticks');
      if (candles) {
        tl.to(
          candles,
          {
            opacity: 0.95,
            scaleY: 1.04,
            transformOrigin: '50% 100%',
            duration: 0.5,
            ease: 'power2.out'
          },
          0
        );
      }

      // ─────────────────────────────────────────────────────────────────
      // STAGE B — DIRECTIONAL MOVEMENT (500–1200 ms)
      // Trajectoires courbes coordonnées des flèches autour du bouclier
      // ─────────────────────────────────────────────────────────────────
      tl.add(() => {
        if (onStageChangeRef.current) onStageChangeRef.current('DIRECTIONAL_MOVEMENT');
      }, 0.5);

      if (greenArrow) {
        tl.to(
          greenArrow,
          {
            x: -6,
            y: -34,
            rotation: -16,
            scale: 1.1,
            duration: 0.7,
            ease: 'sine.inOut'
          },
          0.5
        );
      }

      if (redArrow) {
        tl.to(
          redArrow,
          {
            x: -6,
            y: 34,
            rotation: -16,
            scale: 1.1,
            duration: 0.7,
            ease: 'sine.inOut'
          },
          0.5
        );
      }

      if (shield) {
        tl.to(
          shield,
          {
            y: -8,
            rotateY: -10,
            rotateZ: -2,
            duration: 0.7,
            ease: 'sine.inOut'
          },
          0.5
        );
      }

      // Assombrissement progressif élégant pour préparer l'entrée dans l'Arène
      tl.to(
        backdrop,
        {
          opacity: 0.65,
          duration: 0.7,
          ease: 'power2.inOut'
        },
        0.5
      );

      // ─────────────────────────────────────────────────────────────────
      // STAGE C — COMPOSITION TRANSFORMATION (1200–2000 ms)
      // Centrage viewport, montée en échelle et extension des traînées
      // ─────────────────────────────────────────────────────────────────
      tl.add(() => {
        if (onStageChangeRef.current) onStageChangeRef.current('COMPOSITION_TRANSFORMATION');
      }, 1.2);

      // Le formulaire de login et les menus s'estompent proprement
      const loginEl = document.getElementById('portal-login-card');
      const menusEl = document.getElementById('portal-nav-menus');
      if (loginEl) {
        tl.to(loginEl, { opacity: 0, y: 18, scale: 0.96, duration: 0.45, ease: 'power2.in' }, 1.2);
      }
      if (menusEl) {
        tl.to(menusEl, { opacity: 0, scale: 0.96, duration: 0.45, ease: 'power2.in' }, 1.2);
      }

      // Déplacement unifié vers le centre exact du viewport + montée en échelle
      tl.to(
        composition,
        {
          x: vw / 2 - startW / 2,
          y: vh / 2 - startH / 2,
          scale: 2.25,
          duration: 0.8,
          ease: 'power2.inOut'
        },
        1.2
      );

      // Légère rotation axiale du bouclier (reste parfaitement reconnaissable)
      if (shield) {
        tl.to(
          shield,
          {
            y: 0,
            rotateY: 10,
            rotateZ: 0,
            scale: 1.08,
            duration: 0.8,
            ease: 'power2.inOut'
          },
          1.2
        );
      }

      // Les flèches se replacent en formation d'escorte et activent leurs traînées lumineuses
      if (greenArrow) {
        tl.to(
          greenArrow,
          {
            x: 24,
            y: -24,
            rotation: 0,
            scale: 1.15,
            duration: 0.8,
            ease: 'power2.inOut'
          },
          1.2
        );
        const greenTrail = greenArrow.querySelector('.arrow-light-trail');
        if (greenTrail) {
          tl.to(greenTrail, { opacity: 0.75, duration: 0.6, ease: 'power2.in' }, 1.35);
        }
      }

      if (redArrow) {
        tl.to(
          redArrow,
          {
            x: 24,
            y: 24,
            rotation: 0,
            scale: 1.15,
            duration: 0.8,
            ease: 'power2.inOut'
          },
          1.2
        );
        const redTrail = redArrow.querySelector('.arrow-light-trail');
        if (redTrail) {
          tl.to(redTrail, { opacity: 0.75, duration: 0.6, ease: 'power2.in' }, 1.35);
        }
      }

      tl.to(
        backdrop,
        {
          opacity: 0.88,
          duration: 0.8,
          ease: 'power2.in'
        },
        1.2
      );

      // ─────────────────────────────────────────────────────────────────
      // STAGE D — TRANSITION TO THE ARENA (2000–2800 ms)
      // Zoom caméra contrôlé, déploiement des flèches et bascule /lobby
      // ─────────────────────────────────────────────────────────────────
      tl.to(
        composition,
        {
          scale: zoomScale,
          duration: 0.8,
          ease: 'power3.in'
        },
        2.0
      );

      if (shield) {
        tl.to(
          shield,
          {
            rotateY: 0,
            duration: 0.65,
            ease: 'power2.out'
          },
          2.0
        );
      }

      if (greenArrow) {
        tl.to(
          greenArrow,
          {
            x: 85,
            y: -85,
            scale: 1.35,
            duration: 0.75,
            ease: 'power2.in'
          },
          2.0
        );
      }

      if (redArrow) {
        tl.to(
          redArrow,
          {
            x: 85,
            y: 85,
            scale: 1.35,
            duration: 0.75,
            ease: 'power2.in'
          },
          2.0
        );
      }

      if (particlesWrap) {
        tl.to(
          particlesWrap,
          {
            scale: 1.8,
            opacity: 0,
            duration: 0.55,
            ease: 'power2.in'
          },
          2.05
        );
      }

      // Au pic du zoom (2.55s), bascule vers /lobby pour monter l'Arène derrière le motif
      tl.add(() => {
        if (onMidpointRef.current) {
          onMidpointRef.current();
        }
      }, 2.55);

      // Fondu progressif du bouclier et des flèches pendant le dépassement caméra
      tl.to(
        composition,
        {
          opacity: 0,
          duration: 0.35,
          ease: 'power2.out'
        },
        2.55
      );

      // ─────────────────────────────────────────────────────────────────
      // STAGE E — ARENA REVEAL (2800–3500 ms)
      // Révélation fluide de l'Arène, léger scale-in et balayage lumineux
      // ─────────────────────────────────────────────────────────────────
      tl.add(() => {
        if (onStageChangeRef.current) onStageChangeRef.current('ARENA_REVEAL');
        const lobbyRoot = document.getElementById('arena-lobby-root');
        if (lobbyRoot) {
          gsap.fromTo(
            lobbyRoot,
            { scale: 0.975, opacity: 0.6 },
            { scale: 1, opacity: 1, duration: 0.65, ease: 'power2.out', clearProps: 'transform,opacity' }
          );
        }
      }, 2.8);

      tl.to(
        backdrop,
        {
          opacity: 0,
          duration: 0.65,
          ease: 'power2.out'
        },
        2.8
      );

      if (sweep) {
        tl.to(
          sweep,
          {
            opacity: 0.45,
            duration: 0.15,
            ease: 'power1.in'
          },
          2.82
        );
        tl.to(
          sweep,
          {
            xPercent: 140,
            opacity: 0,
            duration: 0.65,
            ease: 'power2.out'
          },
          2.85
        );
      }

      // Stabilisation finale à 3500 ms
      tl.add(() => {
        if (onStageChangeRef.current) onStageChangeRef.current('COMPLETED');
        if (onCompleteRef.current) onCompleteRef.current();
      }, 3.5);
    });

    return () => ctx.revert();
  }, [isActive, reducedMotion]);

  if (!isActive) return null;

  return (
    <div
      className="fixed inset-0 z-[99998] pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Voile d'arrière-plan sombre cinématique */}
      <div
        ref={backdropRef}
        className="fixed inset-0 bg-[#05070D] opacity-0"
        style={{ willChange: 'opacity' }}
      />

      {/* Composition unifiée : Bouclier doré + Flèches croisées + Particules financières */}
      <div
        ref={compositionRef}
        className="fixed z-[99999] flex items-center justify-center overflow-visible"
        style={{
          top: 0,
          left: 0,
          willChange: 'transform, opacity'
        }}
      >
        {/* Halo doré et émeraude */}
        <div
          ref={auraRef}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 sm:w-52 sm:h-52 rounded-full blur-2xl opacity-35 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(245,194,66,0.6) 0%, rgba(0,230,118,0.28) 45%, rgba(34,211,238,0.14) 70%, transparent 85%)',
            willChange: 'transform, opacity'
          }}
        />

        {/* Petites particules financières ordonnées */}
        <div ref={particlesRef} className="absolute inset-0 pointer-events-none">
          {FINANCIAL_PARTICLES.map((p) => {
            const rad = (p.angle * Math.PI) / 180;
            const tx = Math.cos(rad) * p.dist;
            const ty = Math.sin(rad) * p.dist;
            return (
              <span
                key={p.id}
                className="fin-particle absolute left-1/2 top-1/2 rounded-full opacity-0"
                style={{
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: p.color,
                  boxShadow: `0 0 8px ${p.color}`,
                  transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px))`
                }}
              />
            );
          })}
        </div>

        {/* Flèches directionnelles avec traînées lumineuses */}
        <GreenArrowVisual ref={greenArrowRef} idPrefix="trans-green" showTrail />
        <RedArrowVisual ref={redArrowRef} idPrefix="trans-red" showTrail />

        {/* Bouclier doré central */}
        <ShieldVisual ref={shieldRef} idPrefix="trans-shield" showSheen />
      </div>

      {/* Balayage lumineux financier lors de la révélation du Lobby (Stage E) */}
      <div
        ref={sweepRef}
        className="fixed inset-y-0 left-0 w-1/2 z-[100000] pointer-events-none opacity-0"
        style={{
          background:
            'linear-gradient(105deg, transparent 0%, rgba(245,194,66,0.18) 45%, rgba(0,230,118,0.22) 55%, transparent 100%)',
          willChange: 'transform, opacity'
        }}
      />
    </div>
  );
}
