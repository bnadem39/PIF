import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useGlobalTransition } from './GlobalTransitionProvider';

/**
 * PageTransitionWrapper
 * Enveloppe le <Routes location={displayLocation}> et orchestre les transitions
 * EXIT -> SWEEP -> ENTER à chaque changement de route réel.
 *
 * Garanties :
 * - Ne rejoue pas l'animation sur les re-renders ou navigations vers la même route.
 * - Nettoie `transform` et `opacity` après l'entrée (`clearProps`) pour préserver
 *   les éléments `sticky` / `fixed` internes.
 * - Délègue `/` -> `/lobby` à ShieldTransition lorsque la transition Bouclier est active.
 */
export default function PageTransitionWrapper({ children }) {
  const {
    location,
    displayLocation,
    reducedMotion,
    isShieldTransitionActive,
    getDurationScale,
    beginRouteChange,
    commitLocation,
    triggerSweep,
    triggerSharedMorph,
    setPhase
  } = useGlobalTransition();

  const stageRef = useRef(null);
  const activeTimelineRef = useRef(null);
  const isFirstMountRef = useRef(true);
  const displayLocationRef = useRef(displayLocation);

  useEffect(() => {
    displayLocationRef.current = displayLocation;
  }, [displayLocation]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    // Accès direct à une URL / rafraîchissement : entrée légère sans sortie préalable
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      if (!reducedMotion) {
        gsap.fromTo(
          stage,
          { opacity: 0.7 },
          {
            opacity: 1,
            duration: 0.22,
            ease: 'power2.out',
            clearProps: 'opacity'
          }
        );
      }
      return;
    }

    const currentDisplay = displayLocationRef.current;

    // Navigation sur la même route (ex: query/state update mineur) : pas de transition
    if (location.pathname === currentDisplay.pathname) {
      if (location.key !== currentDisplay.key || location.search !== currentDisplay.search) {
        commitLocation(location);
      }
      return;
    }

    // Interrompt proprement toute transition précédente (navigation rapide / Back-Forward)
    if (activeTimelineRef.current) {
      activeTimelineRef.current.kill();
      activeTimelineRef.current = null;
    }

    const { preset, sharedSnapshot } = beginRouteChange(location);

    // Si géré par ShieldTransition (Login -> Lobby), bascule sans animation générique
    if (preset.managedExternally || isShieldTransitionActive) {
      commitLocation(location);
      gsap.set(stage, { clearProps: 'transform,opacity' });
      setPhase('IDLE');
      return;
    }

    // Mode accessibilité : bascule quasi-instantanée avec fondu minimal
    if (reducedMotion) {
      setPhase('EXIT', preset);
      const tl = gsap.timeline({
        onComplete: () => {
          gsap.set(stage, { clearProps: 'transform,opacity' });
          setPhase('IDLE');
        }
      });
      tl.to(stage, { opacity: 0.35, duration: 0.09, ease: 'power1.in' })
        .add(() => {
          commitLocation(location);
          setPhase('ENTER', preset);
        })
        .to(stage, { opacity: 1, duration: 0.13, ease: 'power1.out' });
      activeTimelineRef.current = tl;
      return () => tl.kill();
    }

    const scale = getDurationScale();
    const exitDur = Math.max(0.12, (preset.exitDuration || 0.2) * scale);
    const enterDur = Math.max(0.18, (preset.enterDuration || 0.28) * scale);

    setPhase('EXIT', preset);

    const tl = gsap.timeline({
      onComplete: () => {
        gsap.set(stage, { clearProps: 'transform,opacity' });
        setPhase('IDLE');
        activeTimelineRef.current = null;
      }
    });

    // 1. EXIT ANIMATION
    tl.to(stage, {
      ...preset.exitVars,
      duration: exitDur,
      ease: preset.exitEase || 'power2.in'
    });

    // 2. TRANSITION MOMENT (Balayage financier + Swap de route + Shared Element)
    tl.add(() => {
      setPhase('SWEEP', preset);
      if (preset.sweepDuration > 0) {
        triggerSweep(preset);
      }
      commitLocation(location);
      if (sharedSnapshot) {
        triggerSharedMorph(sharedSnapshot);
      }
    });

    // 3. ENTER ANIMATION
    tl.fromTo(
      stage,
      preset.enterFrom || { opacity: 0 },
      {
        ...(preset.enterTo || { opacity: 1 }),
        duration: enterDur,
        ease: preset.enterEase || 'power2.out',
        clearProps: 'transform,opacity'
      }
    );

    // Stagger subtil sur les cartes secondaires [data-transition-stagger] (jamais sur les graphiques)
    tl.add(() => {
      setPhase('ENTER', preset);
      const staggerItems = stage.querySelectorAll('[data-transition-stagger]');
      if (staggerItems && staggerItems.length > 0 && staggerItems.length <= 12) {
        gsap.fromTo(
          staggerItems,
          { opacity: 0, y: 10 },
          {
            opacity: 1,
            y: 0,
            duration: 0.24 * scale,
            stagger: 0.04,
            ease: 'power2.out',
            clearProps: 'transform,opacity'
          }
        );
      }
    }, `-=${enterDur * 0.85}`);

    activeTimelineRef.current = tl;

    return () => {
      tl.kill();
    };
  }, [
    location,
    reducedMotion,
    isShieldTransitionActive,
    getDurationScale,
    beginRouteChange,
    commitLocation,
    triggerSweep,
    triggerSharedMorph,
    setPhase
  ]);

  // Failsafe : garantit que la scène ne reste jamais bloquée en opacité 0
  useEffect(() => {
    const guard = setTimeout(() => {
      if (stageRef.current && getComputedStyle(stageRef.current).opacity === '0') {
        gsap.set(stageRef.current, { clearProps: 'transform,opacity' });
        setPhase('IDLE');
      }
    }, 900);
    return () => clearTimeout(guard);
  }, [displayLocation.pathname, setPhase]);

  return (
    <div
      id="page-transition-stage"
      ref={stageRef}
      className="flex flex-col flex-1 min-h-screen w-full"
      style={{ willChange: 'transform, opacity' }}
    >
      {children(displayLocation)}
    </div>
  );
}
