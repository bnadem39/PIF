import { useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import useReducedMotion from '../../hooks/useReducedMotion';

export const TRANSITION_STATES = {
  IDLE: 'IDLE',
  AUTHENTICATING: 'AUTHENTICATING',
  AUTHENTICATION_FAILED: 'AUTHENTICATION_FAILED',
  ACTIVATING: 'ACTIVATING',
  DIRECTIONAL_MOVEMENT: 'DIRECTIONAL_MOVEMENT',
  COMPOSITION_TRANSFORMATION: 'COMPOSITION_TRANSFORMATION',
  ARENA_REVEAL: 'ARENA_REVEAL',
  COMPLETED: 'COMPLETED'
};

/**
 * useLoginTransitionController
 * Machine à états centralisée contrôlant la transition entre le motif Bouclier+Flèches
 * et l'Arène multijoueur. Garantit qu'une seule transition peut s'exécuter à la fois
 * et que l'animation ne démarre qu'après validation réelle du backend.
 */
export function useLoginTransitionController({ onTransitionStateChange, onLoginSuccessProp } = {}) {
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();

  const [state, setState] = useState(TRANSITION_STATES.IDLE);
  const isTransitioningRef = useRef(false);

  const updateState = useCallback(
    (newState) => {
      setState(newState);
      if (onTransitionStateChange) {
        onTransitionStateChange(newState);
      }
    },
    [onTransitionStateChange]
  );

  const handleLoginStart = useCallback(() => {
    if (isTransitioningRef.current) return;
    updateState(TRANSITION_STATES.AUTHENTICATING);
  }, [updateState]);

  const handleLoginError = useCallback(() => {
    isTransitioningRef.current = false;
    updateState(TRANSITION_STATES.AUTHENTICATION_FAILED);
    // Retour immédiat et propre à l'état IDLE
    setTimeout(() => {
      updateState(TRANSITION_STATES.IDLE);
    }, 350);
  }, [updateState]);

  const handleLoginSuccess = useCallback(
    (userData) => {
      if (isTransitioningRef.current) return;
      isTransitioningRef.current = true;
      updateState(TRANSITION_STATES.ACTIVATING);

      // Mesure exacte de la boîte englobante du bouclier sur l'écran
      const shieldEl = document.getElementById('shield-centerpiece');
      const rect = shieldEl ? shieldEl.getBoundingClientRect() : null;

      // Écoute de l'avancement des étapes depuis ShieldTransition
      const handleStageUpdate = (e) => {
        const nextStage = e.detail?.stage;
        if (nextStage && TRANSITION_STATES[nextStage]) {
          updateState(TRANSITION_STATES[nextStage]);
        }
        if (nextStage === 'COMPLETED') {
          isTransitioningRef.current = false;
          window.removeEventListener('pif-shield-transition-stage', handleStageUpdate);
        }
      };
      window.addEventListener('pif-shield-transition-stage', handleStageUpdate);

      // Déclenchement de la transition globale au niveau racine (App.jsx)
      window.dispatchEvent(
        new CustomEvent('pif-start-shield-transition', {
          detail: {
            rect: rect
              ? {
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height
                }
              : null,
            userData,
            reducedMotion
          }
        })
      );

      // Mode accessibilité : fallback rapide si besoin
      if (reducedMotion && onLoginSuccessProp) {
        onLoginSuccessProp(userData);
        navigate('/lobby', { replace: true });
      }
    },
    [reducedMotion, navigate, onLoginSuccessProp, updateState]
  );

  const resetTransition = useCallback(() => {
    isTransitioningRef.current = false;
    updateState(TRANSITION_STATES.IDLE);
  }, [updateState]);

  const isTransitioning =
    state === TRANSITION_STATES.ACTIVATING ||
    state === TRANSITION_STATES.DIRECTIONAL_MOVEMENT ||
    state === TRANSITION_STATES.COMPOSITION_TRANSFORMATION ||
    state === TRANSITION_STATES.ARENA_REVEAL;

  return {
    state,
    isTransitioning,
    reducedMotion,
    handleLoginStart,
    handleLoginSuccess,
    handleLoginError,
    resetTransition
  };
}

export default useLoginTransitionController;
