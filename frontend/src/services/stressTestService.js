// ============================================================================
// AI STRESS TESTING BANCAIRE (Spring Boot /api/v1/stress-test -> service IA)
// ============================================================================
import { ensureAuthenticated, getAuthHeaders } from './realMarketService';

const STRESS_BASE = '/api/v1/stress-test';
const ADMIN_BASE = '/api/v1/admin/stress-test/scenarios';

async function request(url, options = {}) {
  await ensureAuthenticated();
  const res = await fetch(url, { headers: getAuthHeaders(), ...options });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Erreur stress test (${res.status})`);
  }
  return data;
}

export const getStressScenarios = () => request(`${STRESS_BASE}/scenarios`);
export const getStressBanks = () => request(`${STRESS_BASE}/banks`);
export const getStressModels = () => request(`${STRESS_BASE}/models`);

/**
 * @param {{scenarioIds?: number[], customShocks?: object, bankIds?: string[], minCapitalRatio?: number}} body
 */
export const runStressTest = (body) =>
  request(`${STRESS_BASE}/run`, { method: 'POST', body: JSON.stringify(body) });

export const createStressScenario = (scenario) =>
  request(ADMIN_BASE, { method: 'POST', body: JSON.stringify(scenario) });

export const updateStressScenario = (id, scenario) =>
  request(`${ADMIN_BASE}/${id}`, { method: 'PUT', body: JSON.stringify(scenario) });

export const deleteStressScenario = (id) => request(`${ADMIN_BASE}/${id}`, { method: 'DELETE' });

/** Stress inversé : {scenarioId | customShocks, bankIds?, minCapitalRatio?} */
export const runReverseStress = (body) =>
  request(`${STRESS_BASE}/reverse`, { method: 'POST', body: JSON.stringify(body) });

// ── Stress macro-financier 2027-2032 (prévisions, scénarios faible/moyen/sévère, SHAP/LIME) ──
const MACRO_BASE = `${STRESS_BASE}/macro`;
export const getMacroStatus = () => request(`${MACRO_BASE}/status`);
export const getMacroBaseline = (country) => request(`${MACRO_BASE}/baseline?country=${country}`);
export const getMacroModel = () => request(`${MACRO_BASE}/model`);
export const getMacroScenarios = (country) => request(`${MACRO_BASE}/scenarios?country=${country}`);
export const getMacroSensitivity = (country, level) =>
  request(`${MACRO_BASE}/sensitivity?country=${country}&level=${level}`);
export const getMacroXai = (country, level) => request(`${MACRO_BASE}/xai?country=${country}&level=${level}`);
