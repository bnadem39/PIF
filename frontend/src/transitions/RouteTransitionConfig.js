/**
 * RouteTransitionConfig.js
 * Système centralisé de préréglages et de résolution contextuelle des transitions
 * pour PIF Trading Arena.
 */

export const TRANSITION_PRESETS = {
  fade: {
    name: 'fade',
    exitDuration: 0.18,
    sweepDuration: 0,
    enterDuration: 0.24,
    exitEase: 'power2.in',
    enterEase: 'power2.out',
    exitVars: { opacity: 0 },
    enterFrom: { opacity: 0 },
    enterTo: { opacity: 1 }
  },
  slide: {
    name: 'slide',
    exitDuration: 0.2,
    sweepDuration: 0.08,
    enterDuration: 0.28,
    exitEase: 'power2.in',
    enterEase: 'power2.out',
    exitVars: { opacity: 0, x: -24 },
    enterFrom: { opacity: 0, x: 24 },
    enterTo: { opacity: 1, x: 0 }
  },
  slideReverse: {
    name: 'slideReverse',
    exitDuration: 0.2,
    sweepDuration: 0.08,
    enterDuration: 0.28,
    exitEase: 'power2.in',
    enterEase: 'power2.out',
    exitVars: { opacity: 0, x: 24 },
    enterFrom: { opacity: 0, x: -24 },
    enterTo: { opacity: 1, x: 0 }
  },
  scale: {
    name: 'scale',
    exitDuration: 0.2,
    sweepDuration: 0.08,
    enterDuration: 0.3,
    exitEase: 'power2.in',
    enterEase: 'power2.out',
    exitVars: { opacity: 0, scale: 0.975 },
    enterFrom: { opacity: 0, scale: 1.02 },
    enterTo: { opacity: 1, scale: 1 }
  },
  financial: {
    name: 'financial',
    exitDuration: 0.22,
    sweepDuration: 0.15,
    enterDuration: 0.34,
    exitEase: 'power2.in',
    enterEase: 'power3.out',
    sweepColor: 'emerald-gold',
    exitVars: { opacity: 0, y: -12, scale: 0.99 },
    enterFrom: { opacity: 0, y: 16, scale: 0.985 },
    enterTo: { opacity: 1, y: 0, scale: 1 }
  },
  trading: {
    name: 'trading',
    exitDuration: 0.18,
    sweepDuration: 0,
    enterDuration: 0.24,
    exitEase: 'power2.in',
    enterEase: 'power2.out',
    // Restreint et sans zoom excessif pour préserver la lisibilité des graphiques et carnets
    exitVars: { opacity: 0, x: 14 },
    enterFrom: { opacity: 0, x: -14 },
    enterTo: { opacity: 1, x: 0 }
  },
  shared: {
    name: 'shared',
    exitDuration: 0.19,
    sweepDuration: 0.1,
    enterDuration: 0.32,
    exitEase: 'power2.in',
    enterEase: 'power3.out',
    sharedKey: 'trader-avatar',
    exitVars: { opacity: 0, y: 10 },
    enterFrom: { opacity: 0, y: -10 },
    enterTo: { opacity: 1, y: 0 }
  },
  shield: {
    name: 'shield',
    // Géré exclusivement par ShieldTransition.jsx (0 -> 3500 ms)
    managedExternally: true
  }
};

function isArenaPath(path) {
  return path.startsWith('/arena/') || path.startsWith('/room/');
}

function isSpectatorPath(path) {
  return path.startsWith('/spectator/');
}

function isHubPath(path) {
  return path === '/lobby' || path === '/academy' || path === '/learn';
}

/**
 * Résout dynamiquement le préréglage de transition selon le contexte de navigation.
 */
export function resolveRouteTransition(fromPath, toPath, { isShieldActive = false } = {}) {
  if (!fromPath || fromPath === toPath) {
    return TRANSITION_PRESETS.fade;
  }

  // B. Login -> Trading Lobby (via ShieldTransition dédié)
  if (isShieldActive && fromPath === '/' && isHubPath(toPath)) {
    return TRANSITION_PRESETS.shield;
  }

  // A. Landing Page <-> Registration
  if ((fromPath === '/' && toPath === '/register') || (fromPath === '/register' && toPath === '/')) {
    return TRANSITION_PRESETS.scale;
  }
  if (fromPath === '/register' && isHubPath(toPath)) {
    return TRANSITION_PRESETS.financial;
  }

  // C. Lobby -> Trading Arena / Room ou Mode Spectateur
  if (isHubPath(fromPath) && (isArenaPath(toPath) || isSpectatorPath(toPath))) {
    return TRANSITION_PRESETS.financial;
  }

  // D. Arena / Spectateur -> Lobby (transition retour rapide, sans zoom sur graphiques)
  if ((isArenaPath(fromPath) || isSpectatorPath(fromPath)) && (isHubPath(toPath) || toPath === '/')) {
    return TRANSITION_PRESETS.trading;
  }

  // E. Lobby <-> Profile / Customization (élément partagé : avatar du trader)
  if (isHubPath(fromPath) && toPath === '/profile') {
    return TRANSITION_PRESETS.shared;
  }
  if (fromPath === '/profile' && isHubPath(toPath)) {
    return {
      ...TRANSITION_PRESETS.shared,
      exitVars: { opacity: 0, y: -10 },
      enterFrom: { opacity: 0, y: 10 }
    };
  }

  // H. Lobby <-> Academy / Learn
  if (fromPath === '/lobby' && (toPath === '/academy' || toPath === '/learn')) {
    return TRANSITION_PRESETS.slide;
  }
  if ((fromPath === '/academy' || fromPath === '/learn') && toPath === '/lobby') {
    return TRANSITION_PRESETS.slideReverse;
  }

  // Pages d'administration ou fallback
  if (toPath.startsWith('/admin') || fromPath.startsWith('/admin')) {
    return TRANSITION_PRESETS.fade;
  }

  return TRANSITION_PRESETS.fade;
}

