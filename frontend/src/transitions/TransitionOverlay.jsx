import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useGlobalTransition } from './GlobalTransitionProvider';

/**
 * TransitionOverlay
 * Couche visuelle légère (pointer-events-none) pour :
 * 1. Le balayage lumineux financier (émeraude / or / cyan) lors des transitions `financial`.
 * 2. Le morphing d'éléments partagés (ex: avatar trader Lobby <-> Profil).
 */
export default function TransitionOverlay() {
  const ctx = useGlobalTransition();
  const sweepRef = useRef(null);
  const sharedGhostRef = useRef(null);

  const sweepTrigger = ctx?.transitionState?.sweepTrigger || 0;
  const activePreset = ctx?.transitionState?.preset;
  const sharedMorph = ctx?.transitionState?.sharedMorph;
  const reducedMotion = ctx?.reducedMotion;
  const clearSharedMorph = ctx?.clearSharedMorph;

  // 1. Balayage lumineux financier subtil (100-180 ms)
  useEffect(() => {
    if (!sweepTrigger || reducedMotion || !sweepRef.current) return;

    const el = sweepRef.current;
    gsap.killTweensOf(el);

    const tl = gsap.timeline();
    tl.fromTo(
      el,
      { xPercent: -120, opacity: 0 },
      { xPercent: 140, opacity: 0.38, duration: 0.16, ease: 'power2.out' }
    ).to(el, { opacity: 0, duration: 0.12, ease: 'power1.out' }, '-=0.06');

    return () => tl.kill();
  }, [sweepTrigger, reducedMotion]);

  // 2. Animation FLIP de l'élément partagé (ex: avatar Lobby -> Profil)
  useEffect(() => {
    if (!sharedMorph || reducedMotion) return;

    const ghost = sharedGhostRef.current;
    if (!ghost) return;

    let rafId = null;
    let attempts = 0;
    let tween = null;
    let targetEl = null;

    const tryAnimateToTarget = () => {
      attempts += 1;
      targetEl = document.querySelector(`[data-shared-id="${sharedMorph.sharedId}"]`);

      if (!targetEl) {
        if (attempts < 4) {
          rafId = requestAnimationFrame(tryAnimateToTarget);
          return;
        }
        // Si la destination n'est pas encore prête (ex: chargement asynchrone), abandon propre
        if (clearSharedMorph) clearSharedMorph();
        return;
      }

      const targetRect = targetEl.getBoundingClientRect();
      if (!targetRect || targetRect.width === 0 || targetRect.height === 0) {
        if (clearSharedMorph) clearSharedMorph();
        return;
      }

      // Masque brièvement la cible pendant le vol du fantôme pour éviter le dédoublement
      targetEl.style.opacity = '0';

      const src = sharedMorph.rect;
      const scaleX = targetRect.width / src.width;
      const scaleY = targetRect.height / src.height;
      const dx = targetRect.left + targetRect.width / 2 - (src.left + src.width / 2);
      const dy = targetRect.top + targetRect.height / 2 - (src.top + src.height / 2);

      gsap.set(ghost, {
        x: src.left,
        y: src.top,
        width: src.width,
        height: src.height,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        transformOrigin: '50% 50%'
      });

      tween = gsap.to(ghost, {
        x: src.left + dx,
        y: src.top + dy,
        scaleX,
        scaleY,
        duration: 0.34,
        ease: 'power3.inOut',
        onComplete: () => {
          if (targetEl) targetEl.style.opacity = '1';
          if (clearSharedMorph) clearSharedMorph();
        }
      });
    };

    rafId = requestAnimationFrame(tryAnimateToTarget);

    // Failsafe pour ne jamais laisser la cible invisible
    const failsafe = setTimeout(() => {
      if (targetEl) targetEl.style.opacity = '1';
      if (clearSharedMorph) clearSharedMorph();
    }, 650);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      clearTimeout(failsafe);
      if (tween) tween.kill();
      if (targetEl) targetEl.style.opacity = '1';
    };
  }, [sharedMorph, reducedMotion, clearSharedMorph]);

  const sweepGradient =
    activePreset?.sweepColor === 'emerald-gold'
      ? 'linear-gradient(105deg, transparent 0%, rgba(16,185,129,0.22) 40%, rgba(245,194,66,0.25) 55%, rgba(34,211,238,0.16) 70%, transparent 100%)'
      : 'linear-gradient(105deg, transparent 0%, rgba(34,211,238,0.18) 48%, rgba(16,185,129,0.18) 58%, transparent 100%)';

  return (
    <div className="fixed inset-0 z-[9990] pointer-events-none select-none overflow-hidden" aria-hidden="true">
      {/* Balayage lumineux financier */}
      <div
        ref={sweepRef}
        className="fixed inset-y-0 left-0 w-[45vw] opacity-0"
        style={{
          background: sweepGradient,
          willChange: 'transform, opacity'
        }}
      />

      {/* Fantôme d'élément partagé (Avatar du Trader) */}
      {sharedMorph && !reducedMotion && (
        <div
          ref={sharedGhostRef}
          className="fixed top-0 left-0 overflow-hidden flex items-center justify-center shadow-[0_0_24px_rgba(245,194,66,0.45)]"
          style={{
            borderRadius: sharedMorph.borderRadius,
            border: sharedMorph.border,
            background: sharedMorph.background,
            willChange: 'transform, opacity'
          }}
        >
          {sharedMorph.imgSrc ? (
            <img
              src={sharedMorph.imgSrc}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-xs font-black text-amber-400">{sharedMorph.textFallback}</span>
          )}
        </div>
      )}
    </div>
  );
}

