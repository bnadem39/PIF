import React, { useEffect, useMemo, useState } from 'react';
import { Info, RefreshCw } from 'lucide-react';
import {
  getMacroStatus,
  getMacroBaseline,
  getMacroModel,
  getMacroScenarios,
  getMacroSensitivity,
  getMacroXai
} from '../services/stressTestService';

const LEVELS = [
  { key: 'faible', label: 'Faible', color: '#34D399' },
  { key: 'moyen', label: 'Moyen', color: '#FBBF24' },
  { key: 'severe', label: 'Sévère', color: '#FB7185' }
];
const LEVEL_LABEL = Object.fromEntries(LEVELS.map((l) => [l.key, l.label]));
const VAR_LABEL = {
  gdp_growth: 'Croissance du PIB (%)',
  inflation: 'Inflation (%)',
  unemployment: 'Chômage (%)',
  fx_change: 'Variation du taux de change (%)',
  credit_private_gdp: 'Crédit privé (% du PIB)'
};
const MODEL_LABEL = { naive: 'Naïf', mean5: 'Moyenne 5 ans', arima: 'ARIMA', sarima: 'SARIMA', lstm: 'LSTM', xgboost: 'XGBoost', ridge: 'Ridge', random_forest: 'Forêt aléatoire', moyenne_pays: 'Moyenne pays' };
const BASE_COLOR = '#38BDF8';

const num = (v, d = 2) => (v == null || Number.isNaN(v) ? '-' : Number(v).toFixed(d));
const signed = (v, d = 2) => (v == null ? '-' : `${v > 0 ? '+' : ''}${Number(v).toFixed(d)}`);

function Card({ title, children, right }) {
  return (
    <section className="bg-[#0F172A] border border-[#1E293B] rounded-xl p-3">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** Courbe SVG : historique, prévision et bande de confiance (ou plusieurs séries sans bande). */
function LineChart({ series, bands = [], height = 150, yLabel }) {
  const W = 360;
  const pad = { l: 38, r: 16, t: 8, b: 20 };
  const pts = series.flatMap((s) => s.points).concat(bands.flatMap((b) => b.points));
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.flatMap((p) => [p.y, p.lo ?? p.y, p.hi ?? p.y]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y1 - y0 < 1e-6) { y0 -= 1; y1 += 1; }
  const px = (x) => pad.l + ((x - x0) / Math.max(1, x1 - x0)) * (W - pad.l - pad.r);
  const py = (y) => pad.t + (1 - (y - y0) / (y1 - y0)) * (height - pad.t - pad.b);
  const path = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ');
  const ticks = [y0, (y0 + y1) / 2, y1];
  const years = [x0, Math.round((x0 + x1) / 2), x1];
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full" role="img" aria-label={yLabel}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={py(t)} y2={py(t)} stroke="#1E293B" />
          <text x={pad.l - 4} y={py(t) + 3} textAnchor="end" fontSize="9" fill="#94A3B8">{num(t, 1)}</text>
        </g>
      ))}
      {years.map((yr) => (
        <text key={yr} x={px(yr)} y={height - 5} textAnchor={yr === x1 ? 'end' : 'middle'} fontSize="9" fill="#94A3B8">{yr}</text>
      ))}
      {bands.map((b) => {
        const up = b.points.map((p) => `${px(p.x).toFixed(1)},${py(p.hi).toFixed(1)}`);
        const down = [...b.points].reverse().map((p) => `${px(p.x).toFixed(1)},${py(p.lo).toFixed(1)}`);
        return <polygon key={b.name} points={[...up, ...down].join(' ')} fill={b.color} opacity="0.15" />;
      })}
      {series.map((s) => (
        <path key={s.name} d={path(s.points)} fill="none" stroke={s.color} strokeWidth="1.8" strokeDasharray={s.dashed ? '4 3' : undefined} />
      ))}
    </svg>
  );
}

function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-3 pt-1 text-xs text-slate-400">
      {items.map((i) => (
        <span key={i.name} className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-1.5 rounded-sm" style={{ background: i.color }} />{i.name}
        </span>
      ))}
    </div>
  );
}

/** Barres horizontales d'effet (négatif = baisse), échelle commune. */
function EffectBars({ rows, unit = '', digits = 2, oneSided = false }) {
  const max = Math.max(1e-9, ...rows.map((r) => Math.abs(r.value)));
  if (oneSided) {
    return (
      <div className="space-y-1">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_72px] items-center gap-2 text-[13px]">
            <span className="text-slate-300 truncate" title={r.label}>{r.label}</span>
            <div className="h-2.5 rounded-sm bg-[#38BDF8]" style={{ width: `${(r.value / max) * 100}%` }} />
            <span className="font-mono text-right text-slate-300">{num(r.value, digits)}{unit}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-1">
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_72px] items-center gap-2 text-[13px]">
          <span className="text-slate-300 truncate" title={r.label}>{r.label}</span>
          <div className="relative h-3">
            <div className="absolute inset-y-0 left-1/2 border-l border-slate-600" />
            <div
              className={`absolute inset-y-0 rounded-sm ${r.value < 0 ? 'bg-rose-400' : 'bg-emerald-400'}`}
              style={r.value >= 0
                ? { left: '50%', width: `${(r.value / max) * 50}%` }
                : { right: '50%', width: `${(-r.value / max) * 50}%` }}
            />
          </div>
          <span className="font-mono text-right text-slate-300">{signed(r.value, digits)}{unit}</span>
        </div>
      ))}
    </div>
  );
}

function Verdict({ text }) {
  const robust = /ROBUSTE/.test(text || '') && !/INVESTIGUER/.test(text || '');
  const cls = robust
    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
    : 'bg-amber-500/15 border-amber-500/40 text-amber-300';
  return <div className={`rounded-lg border p-2 text-[13px] ${cls}`}>{text}</div>;
}

export default function MacroStressPanel() {
  const [status, setStatus] = useState(null);
  const [country, setCountry] = useState('TN');
  const [level, setLevel] = useState('severe');
  const [baseline, setBaseline] = useState(null);
  const [scen, setScen] = useState(null);
  const [sens, setSens] = useState(null);
  const [xai, setXai] = useState(null);
  const [model, setModel] = useState(null);
  const [error, setError] = useState(null);
  const [xaiError, setXaiError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getMacroStatus().then(setStatus).catch((e) => setError(e.message));
    getMacroModel().then(setModel).catch(() => {});
  }, []);

  // Données dépendant du pays
  useEffect(() => {
    let off = false;
    setLoading(true);
    setError(null);
    Promise.all([getMacroBaseline(country), getMacroScenarios(country)])
      .then(([b, s]) => { if (!off) { setBaseline(b); setScen(s); } })
      .catch((e) => { if (!off) { setError(e.message); setBaseline(null); setScen(null); } })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [country]);

  // Données dépendant du pays et du niveau
  useEffect(() => {
    let off = false;
    setXaiError(null);
    getMacroSensitivity(country, level).then((d) => { if (!off) setSens(d); }).catch(() => { if (!off) setSens(null); });
    getMacroXai(country, level)
      .then((d) => { if (!off) setXai(d); })
      .catch((e) => { if (!off) { setXai(null); setXaiError(e.message); } });
    return () => { off = true; };
  }, [country, level]);

  const countries = status?.forecast_countries?.length ? status.forecast_countries : ['TN'];

  const forecastCharts = useMemo(() => {
    if (!baseline) return [];
    return Object.keys(baseline.labels).map((v) => {
      const hist = baseline.history.filter((r) => r.variable === v).map((r) => ({ x: r.year, y: r.value }));
      const fc = baseline.forecast.filter((r) => r.variable === v && r.year >= 2027);
      const last = hist[hist.length - 1];
      const fpts = fc.map((r) => ({ x: r.year, y: r.value, lo: r.lower, hi: r.upper }));
      return {
        v,
        model: fc[0]?.model,
        series: [
          { name: 'Historique', color: '#94A3B8', points: hist.slice(-12) },
          { name: 'Prévision', color: BASE_COLOR, dashed: true, points: last ? [last, ...fpts] : fpts }
        ],
        bands: [{ name: 'IC', color: BASE_COLOR, points: fpts }]
      };
    });
  }, [baseline]);

  const pathSeries = (key) => {
    if (!scen) return { series: [] };
    const actualPt = { x: scen.actual.year, y: scen.actual[key] };
    const colors = { baseline: BASE_COLOR, ...Object.fromEntries(LEVELS.map((l) => [l.key, l.color])) };
    const names = { baseline: 'Baseline', ...LEVEL_LABEL };
    return {
      series: ['baseline', 'faible', 'moyen', 'severe'].map((sc) => ({
        name: names[sc],
        color: colors[sc],
        points: scen.paths.filter((p) => p.scenario === sc && p.year >= 2022).map((p) => ({ x: p.year, y: p[key] }))
      })).map((s) => ({ ...s, points: [actualPt, ...s.points] }))
    };
  };
  const roaChart = useMemo(() => pathSeries('bank_roa'), [scen]); // eslint-disable-line react-hooks/exhaustive-deps
  const zChart = useMemo(() => pathSeries('bank_zscore'), [scen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !scen) {
    return (
      <Card title="Stress macro 2027-2032">
        <div className="text-xs text-rose-300">{error}</div>
        <p className="text-xs text-slate-400 mt-1">
          Les modèles macro n'ont peut-être pas encore été générés : lancer dans <code>ai</code> les commandes
          <code> python -m stress.macro.forecasting</code>, <code>satellite</code>, <code>scenarios</code>.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs text-slate-400 flex items-center gap-1.5">
          Pays
          <select value={country} onChange={(e) => setCountry(e.target.value)}
                  className="bg-[#0F172A] border border-[#1E293B] rounded px-2 py-1 text-slate-200">
            {countries.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <div className="flex gap-1">
          {LEVELS.map((l) => (
            <button key={l.key} onClick={() => setLevel(l.key)}
                    className={`px-2 py-1 rounded border text-xs font-semibold ${level === l.key ? 'border-slate-300 text-slate-100' : 'border-[#1E293B] text-slate-400 hover:text-slate-200'}`}
                    style={level === l.key ? { background: `${l.color}22` } : undefined}>
              {l.label}
            </button>
          ))}
        </div>
        {loading && <RefreshCw size={13} className="animate-spin text-slate-400" />}
        <div className="flex items-start gap-1.5 text-xs text-amber-300/90 max-w-xl">
          <Info size={13} className="mt-0.5 shrink-0" />
          <span>Données World Bank annuelles (≈30 points par série) : projections pédagogiques, avec intervalles d'incertitude larges.</span>
        </div>
      </div>

      {/* 1. Prévisions baseline */}
      <Card title="1. Prévisions macro 2027-2032 (baseline, intervalle de confiance 95 %)">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {forecastCharts.map((c) => (
            <div key={c.v} className="rounded-lg border border-[#1E293B] p-2">
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span className="font-semibold">{VAR_LABEL[c.v] || c.v}</span>
                <span className="text-slate-400">{MODEL_LABEL[c.model] || c.model}</span>
              </div>
              <LineChart series={c.series} bands={c.bands} yLabel={VAR_LABEL[c.v]} />
            </div>
          ))}
        </div>
        {baseline?.note && <p className="text-xs text-slate-400 mt-2">{baseline.note}</p>}
      </Card>

      {/* 2. Scénarios vs situation actuelle */}
      <Card title="2. Scénarios faible / moyen / sévère face à la situation actuelle">
        {scen && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-lg border border-[#1E293B] p-2">
                <div className="text-xs font-semibold text-slate-300 mb-1">ROA (%) : actuel {num(scen.actual.bank_roa)} en {scen.actual.year}</div>
                <LineChart series={roaChart.series} yLabel="ROA" />
              </div>
              <div className="rounded-lg border border-[#1E293B] p-2">
                <div className="text-xs font-semibold text-slate-300 mb-1">Z-score : actuel {num(scen.actual.bank_zscore, 1)} en {scen.actual.year}</div>
                <LineChart series={zChart.series} yLabel="Z-score" />
              </div>
            </div>
            <Legend items={[{ name: 'Baseline', color: BASE_COLOR }, ...LEVELS.map((l) => ({ name: l.label, color: l.color }))]} />
            <table className="w-full text-[13px]">
              <thead className="text-slate-400">
                <tr>
                  <th className="text-left py-1">Scénario</th>
                  <th className="text-right py-1">ROA minimal</th>
                  <th className="text-right py-1">Δ ROA (pire année)</th>
                  <th className="text-right py-1">Δ Z-score (pire année)</th>
                </tr>
              </thead>
              <tbody>
                {scen.summary.map((r) => (
                  <tr key={r.scenario} className="border-t border-[#1E293B] text-slate-200">
                    <td className="py-1">{r.scenario === 'baseline' ? 'Baseline' : LEVEL_LABEL[r.scenario]}</td>
                    <td className="text-right font-mono">{num(r.roa_min)} <span className="text-slate-400">({r.roa_min_year})</span></td>
                    <td className="text-right font-mono">{signed(r.d_roa_pire)}</td>
                    <td className="text-right font-mono">{signed(r.d_zscore_pire)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
              {scen.shocks.map((s) => (
                <div key={s.variable} className="rounded-lg border border-[#1E293B] p-2 text-[13px]">
                  <div className="text-xs font-semibold text-slate-300">{s.label} ({s.direction})</div>
                  <div className="font-mono text-slate-200">
                    {LEVELS.map((l) => `${l.label[0]} ${num(s[l.key], 1)}`).join('  ·  ')}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-400">
              Chocs calibrés sur l'historique des 12 pays (médiane, 75e et 90e centile des écarts défavorables à la moyenne des 5 dernières années),
              appliqués progressivement entre 2027 et 2032 ({scen.profile.shares.map((s) => `${Math.round(s * 100)} %`).join(' / ')}).
            </p>
          </div>
        )}
      </Card>

      {/* 3. Effet de chaque variable seule */}
      <Card title={`3. Effet de chaque variable seule (scénario ${LEVEL_LABEL[level]?.toLowerCase()})`}>
        {sens ? (
          <div className="space-y-2">
            <EffectBars
              rows={sens.rows.map((r) => ({ key: r.variable, label: VAR_LABEL[r.variable] || r.label || r.variable, value: r.d_roa_pire }))}
              unit=" pt"
            />
            <p className="text-xs text-slate-400">
              Variation du ROA dans la pire année quand une seule variable est choquée, les autres restant à la baseline.
              Somme des effets isolés : {signed(sens.sum_isolated_d_roa)} pt, effet du scénario combiné : {signed(sens.total_d_roa)} pt.
            </p>
          </div>
        ) : <div className="text-xs text-slate-400">Chargement…</div>}
      </Card>

      {/* 4. SHAP / LIME */}
      <Card title="4. Pourquoi le ROA baisse : explications SHAP et LIME">
        {xai ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-1">SHAP : contribution à la baisse du ROA</div>
                <EffectBars rows={xai.drivers.map((d) => ({ key: d.variable, label: d.variable, value: d['Δ ROA (SHAP)'] }))} />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-1">LIME : contribution locale</div>
                <EffectBars rows={xai.drivers.map((d) => ({ key: d.variable, label: d.variable, value: d['Δ ROA (LIME)'] }))} />
              </div>
            </div>
            {xai.agreement?.verdict && <Verdict text={xai.agreement.verdict} />}
            {xai.info && (
              <p className="text-xs text-slate-400">
                Année la plus touchée : {xai.info.year}, ROA {num(xai.info.roa_base)} % (baseline) → {num(xai.info.roa_sev)} % (écart {signed(xai.info.delta_total)}).
                SHAP est exact sur le modèle d'arbres ; LIME sert de contre-vérification (modèle linéaire local).
              </p>
            )}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-1">Importance globale du modèle (SHAP)</div>
              <EffectBars
                rows={xai.global.map((g) => ({ key: g.variable, label: g.variable, value: g['part_%'] }))}
                unit=" %" digits={1} oneSided
              />
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-400">{xaiError || 'Chargement…'}</div>
        )}
      </Card>

      {/* Choix du modèle */}
      {model && (
        <Card title="Choix du modèle : justification">
          <div className="space-y-2 text-[13px] text-slate-300">
            <ul className="list-disc pl-4 text-slate-400">
              {model.design.map((d) => <li key={d}>{d}</li>)}
            </ul>
            <table className="w-full">
              <thead className="text-slate-400">
                <tr>
                  <th className="text-left py-1">Cible</th>
                  <th className="text-left py-1">Modèle</th>
                  <th className="text-right py-1" title="Erreur quadratique moyenne sur la période de test 2015-2021 : plus bas = mieux">RMSE test</th>
                </tr>
              </thead>
              <tbody>
                {[['ROA', model.roa], ['Z-score', model.zscore]].flatMap(([t, rows]) =>
                  rows.map((r) => (
                    <tr key={`${t}-${r.model}`} className="border-t border-[#1E293B] text-slate-200">
                      <td className="py-1">{t}</td>
                      <td>{MODEL_LABEL[r.model] || r.model}</td>
                      <td className="text-right font-mono">{num(r.rmse)}</td>
                    </tr>
                  )))}
              </tbody>
            </table>
            <p className="text-xs text-slate-400">
              Contraintes de signe imposées à XGBoost : {Object.entries(model.monotone_constraints).map(([k, v]) => `${k} ${v > 0 ? '↗' : '↘'}`).join(', ')}.
            </p>
          </div>
        </Card>
      )}
    </div>
  );
}
