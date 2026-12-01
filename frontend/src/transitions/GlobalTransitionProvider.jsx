import React, { createContext, useContext, useState, useRef, useCallback, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import useReducedMotion from '../hooks/useReducedMotion';
import { resolveRouteTransition } from './RouteTransitionConfig';

const GlobalTransitionContext = createContext(null);

export function useGlobalTransition() {
  return useContext(GlobalTransitionContext);
}

/**
 * Capture visuelle légère d'un élément partagé (ex: avatar du trader)
 * avant démontage de la page source.
 */
function captureSharedElementSnapshot(sharedId) {
  if (typeof document === 'undefined' || !sharedId) return null;
  const el = document.querySelector(`[data-shared-id="${sharedId}"]`);
  if (!el) return null;

  const rect = el.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) return null;

  const style = window.getComputedStyle(el);
  const img = el.querySelector('img');

  return {
    sharedId,
    rect: {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height
    },
    borderRadius: style.borderRadius || '9999px',
    border: style.border || '2px solid rgba(245, 194, 66, 0.5)',
    background: style.backgroundColor || '#0B1120',
    imgSrc: img && img.complete && img.naturalWidth > 0 ? img.src : null,
    textFallback: !img ? (el.textContent || '').trim().slice(0, 2) : ''
  };
}

/**
 * GlobalTransitionProvider
 * Centralise l'état de transition de l'application, les préréglages contextuels,
 * le support reduced-motion et les transitions d'éléments partagés.
 */
export function GlobalTransitionProvider({ children, isShieldTransitionActive = false }) {
  const location = useLocation();
  const reducedMotion = useReducedMotion();

  const [displayLocation, setDisplayLocation] = useState(location);
  const [transitionState, setTransitionState] = useState({
    isTransitioning: false,
    phase: 'IDLE', // 'IDLE' | 'EXIT' | 'SWEEP' | 'ENTER'
    preset: null,
    sweepTrigger: 0,
    sharedMorph: null
  });

  const previousPathRef = useRef(location.pathname);
  const shieldActiveRef = useRef(isShieldTransitionActive);

  useEffect(() => {
    shieldActiveRef.current = isShieldTransitionActive;
  }, [isShieldTransitionActive]);

  const getDurationScale = useCallback(() => {
    if (reducedMotion) return 0.5;
    if (typeof window !== 'undefined' && window.innerWidth < 768) return 0.78;
    return 1;
  }, [reducedMotion]);

  const beginRouteChange = useCallback(
    (nextLocation) => {
      const fromPath = previousPathRef.current;
      const toPath = nextLocation.pathname;

      const preset = resolveRouteTransition(fromPath, toPath, {
        isShieldActive: shieldActiveRef.current
      });

      let sharedSnapshot = null;
      if (preset.sharedKey && !reducedMotion) {
        sharedSnapshot = captureSharedElementSnapshot(preset.sharedKey);
      }

      return { preset, sharedSnapshot };
    },
    [reducedMotion]
  );

  const commitLocation = useCallback((nextLocation) => {
    previousPathRef.current = nextLocation.pathname;
    setDisplayLocation(nextLocation);
  }, []);

  const triggerSweep = useCallback((preset) => {
    if (reducedMotion || !preset || !preset.sweepDuration) return;
    setTransitionState((prev) => ({
      ...prev,
      sweepTrigger: prev.sweepTrigger + 1,
      preset
    }));
  }, [reducedMotion]);

  const triggerSharedMorph = useCallback((snapshot) => {
    if (reducedMotion || !snapshot) return;
    setTransitionState((prev) => ({
      ...prev,
      sharedMorph: { ...snapshot, id: Date.now() }
    }));
  }, [reducedMotion]);

  const clearSharedMorph = useCallback(() => {
    setTransitionState((prev) => ({
      ...prev,
      sharedMorph: null
    }));
  }, []);

  const setPhase = useCallback((phase, preset = null) => {
    setTransitionState((prev) => ({
      ...prev,
      isTransitioning: phase !== 'IDLE',
      phase,
      preset: preset || prev.preset
    }));
  }, []);

  const value = {
    location,
    displayLocation,
    reducedMotion,
    isShieldTransitionActive,
    transitionState,
    getDurationScale,
    beginRouteChange,
    commitLocation,
    triggerSweep,
    triggerSharedMorph,
    clearSharedMorph,
    setPhase
  };

  return (
    <GlobalTransitionContext.Provider value={value}>
      {children}
    </GlobalTransitionContext.Provider>
  );
}

export default GlobalTransitionProvider;

