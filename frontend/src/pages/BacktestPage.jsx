import React, { useEffect, useMemo, useState } from 'react';
import { History, Play, RefreshCw, AlertTriangle, Info, Trophy, BrainCircuit, Scale } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { getBacktestStrategies, runBacktest } from '../services/backtestService';
import { getRealSymbols } from '../services/realMarketService';

// Une couleur par stratégie, dans l'ordre du catalogue (achat-conservation en gris : c'est la référence)
const STRATEGY_COLOR = {
  BUY_AND_HOLD: '#94A3B8',
  SMA_CROSSOVER: '#38BDF8',
  RSI_REVERSION: '#F59E0B',
  MACD_CROSSOVER: '#A78BFA',
  BOLLINGER_REVERSION: '#F472B6',
  AI_SIGNAL: '#34D399'
};
const DEFAULT_SELECTION = ['BUY_AND_HOLD', 'SMA_CROSSOVER', 'RSI_REVERSION', 'AI_SIGNAL'];

// Phrase simple (sans jargon) affichée sous chaque stratégie, en complément de la description technique
const STRATEGY_SIMPLE_DESC = {
  BUY_AND_HOLD: "Achète l'actif au départ et le garde jusqu'à la fin, sans aucune autre opération.",
  SMA_CROSSOVER: 'Achète quand le prix dépasse sa moyenne récente, vend quand il redescend dessous.',
  RSI_REVERSION: 'Achète quand le prix a beaucoup baissé récemment, en pariant sur un retour à la normale.',
  MACD_CROSSOVER: 'Suit les changements de tendance en comparant deux moyennes de prix.',
  BOLLINGER_REVERSION: "Achète quand le prix s'écarte fortement de sa moyenne, en pariant sur un retour vers elle.",
  AI_SIGNAL: "Suit les signaux d'achat et de vente calculés par le modèle d'intelligence artificielle."
};

const VERDICT_STYLE = {
  FIABLE: { label: 'Fiable', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  A_SURVEILLER: { label: 'À surveiller', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  FRAGILE: { label: 'Fragile', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' }
};
const BENCH_COLOR = '#FACC15';

const pct = (v, d = 1) => (v == null ? '-' : `${(v * 100).toFixed(d)} %`);
const num = (v, d = 2) => (v == null ? '-' : v.toFixed(d));
const money = (v) => (v == null ? '-' : Math.round(v).toLocaleString('fr-FR'));

// Colonnes du tableau comparatif : better = sens dans lequel la valeur est meilleure
const METRICS = [
  { key: 'totalReturn', label: 'Rendement', fmt: pct, better: 1, hint: 'Gain ou perte total sur toute la période, en pourcentage du capital investi.' },
  { key: 'cagr', label: 'Rend. annualisé', fmt: pct, better: 1, hint: 'Rendement moyen ramené à une base annuelle (CAGR), pour comparer des périodes différentes.' },
  { key: 'volatility', label: 'Volatilité', fmt: pct, better: -1, hint: 'Amplitude des variations de prix : plus elle est élevée, plus le risque est important.' },
  { key: 'sharpe', label: 'Sharpe', fmt: num, better: 1, hint: 'Ratio de Sharpe : rendement obtenu par unité de risque pris. Plus il est élevé, meilleur est le couple rendement/risque.' },
  { key: 'sortino', label: 'Sortino', fmt: num, better: 1, hint: 'Comme le ratio de Sharpe, mais ne pénalise que les baisses de prix (pas la volatilité positive).' },
  { key: 'maxDrawdown', label: 'Perte max.', fmt: pct, better: 1, hint: 'Max Drawdown : la plus grosse baisse subie depuis un sommet avant de remonter.' },
  { key: 'calmar', label: 'Calmar', fmt: num, better: 1, hint: 'Ratio de Calmar : rendement annualisé comparé à la pire perte subie (Max Drawdown).' },
  { key: 'trades', label: 'Trades', fmt: (v) => v, hint: "Nombre total d'ordres passés par la stratégie sur la période." },
  { key: 'winRate', label: 'Réussite', fmt: (v) => pct(v, 0), better: 1, hint: "Taux de réussite : part des trades clôturés avec un gain." },
  { key: 'profitFactor', label: 'Profit factor', fmt: num, better: 1, hint: 'Somme des gains divisée par la somme des pertes. Supérieur à 1 = stratégie gagnante.' },
  { key: 'exposure', label: 'Exposition', fmt: (v) => pct(v, 0), hint: 'Part du temps où la stratégie est investie sur le marché (hors du temps en cash).' },
  { key: 'beta', label: 'Bêta', fmt: num, hint: "Bêta : sensibilité de l'actif aux mouvements du marché (1 = suit le marché, >1 = plus volatil)." },
  { key: 'totalCosts', label: 'Frais', fmt: money, better: -1, hint: "Total des frais de transaction payés sur la période." }
];

function Card({ title, children, right }) {
  return (
    <section className="bg-[#0F172A] border border-[#1E293B] rounded-xl p-3">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** Courbes multi-séries en SVG (valeur du portefeuille ou drawdown), axe des dates partagé. */
function LineChart({ series, valueKey, height = 220, format, zeroLine = false }) {
  const [hover, setHover] = useState(null);
  const width = 900;
  const pad = { l: 56, r: 8, t: 8, b: 20 };
  const n = series[0]?.points.length || 0;
  if (!n) return null;

  let min = Infinity;
  let max = -Infinity;
  series.forEach((s) => s.points.forEach((p) => {
    min = Math.min(min, p[valueKey]);
    max = Math.max(max, p[valueKey]);
  }));
  if (zeroLine) max = Math.max(max, 0);
  if (max === min) max = min + 1;
  const x = (i) => pad.l + (i / Math.max(1, n - 1)) * (width - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => min + f * (max - min));
  const dateTicks = [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1];

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const i = Math.round(((px - pad.l) / (width - pad.l - pad.r)) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke="#1E293B" />
            <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#64748B">{format(v)}</text>
          </g>
        ))}
        {dateTicks.map((i) => (
          <text key={i} x={x(i)} y={height - 4} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="10" fill="#64748B">
            {series[0].points[i].date}
          </text>
        ))}
        {series.map((s) => (
          <polyline
            key={s.key}
            fill="none"
            stroke={s.color}
            strokeWidth={s.key.startsWith('BUY_AND_HOLD') ? 1.5 : 2}
            strokeDasharray={s.key.startsWith('BUY_AND_HOLD') ? '4 3' : undefined}
            points={s.points.map((p, i) => `${x(i).toFixed(1)},${y(p[valueKey]).toFixed(1)}`).join(' ')}
          />
        ))}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={height - pad.b} stroke="#475569" />}
      </svg>
      {hover != null && (
        <div className="absolute top-1 left-16 bg-[#0B1120]/95 border border-[#334155] rounded-lg px-2 py-1.5 text-[13px] pointer-events-none">
          <div className="text-slate-400 mb-0.5">{series[0].points[hover].date}</div>
          {series.map((s) => (
            <div key={s.key} className="flex justify-between gap-3">
              <span style={{ color: s.color }}>{s.label}</span>
              <span className="font-mono text-slate-200">{format(s.points[hover][valueKey])}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ParamInputs({ info, values, onChange }) {
  if (!info.params.length) return null;
  return (
    <div className="grid grid-cols-2 gap-1.5 mt-1.5 pl-5">
      {info.params.map((p) => (
        <label key={p.name} className="text-xs text-slate-300">
          {p.label}
          <input
            type="number"
            min={p.min}
            max={p.max}
            step={p.integer ? 1 : 0.01}
            value={values[p.name] ?? p.defaultValue}
            onChange={(e) => onChange(p.name, e.target.value === '' ? undefined : Number(e.target.value))}
            className="w-full mt-0.5 bg-[#1E293B] border border-[#334155] rounded px-1.5 py-1 text-sm text-slate-200"
          />
        </label>
      ))}
    </div>
  );
}

/**
 * Backtesting & comparaison de stratégies (cahier §3.2).
 */
// Périodes de crise réelles couvertes par les données (historique BVMT : janvier 2010 → décembre 2022).
// La crise de 2008 n'est pas disponible. Le signal IA a été entraîné jusqu'en juin 2020 : sur ces périodes il est
// testé sur des données déjà vues, et le backend l'indique dans les avertissements.
const CRISIS_PERIODS = [
  { key: 'covid', label: 'COVID-19 (2020)', start: '2020-02-17', end: '2020-06-30', hint: 'Chute mondiale de février-mars 2020, puis rebond.' },
  { key: 'revolution', label: 'Année 2011 (révolution)', start: '2011-01-03', end: '2011-12-30', hint: "Révolution tunisienne et instabilité qui a suivi sur la Bourse de Tunis." }
];

const WHY_STRATEGIES = [
  ['Achat-conservation (buy & hold)', 'Acheter et garder : la référence que toute stratégie doit battre.'],
  ['Croisement de moyennes (SMA)', 'Suivre la tendance.'],
  ['RSI', 'Un titre trop monté ou trop baissé revient à la normale (retour à la moyenne).'],
  ['MACD', "L'élan se poursuit (momentum)."],
  ['Bandes de Bollinger', 'Un prix sorti de sa zone habituelle réagit (volatilité).'],
  ['Signal IA (XGBoost)', 'Apprendre les motifs sur 28 indicateurs (apprentissage automatique).']
];

// Résultats de ai/compare_models.py (mêmes données, mêmes 5 découpes temporelles) : voir ai/docs/model_comparison.md
const MODEL_COMPARISON = [
  { name: 'Régression logistique', dir: '0,531', macro: '0,635' },
  { name: 'Random Forest', dir: '0,565', macro: '0,633' },
  { name: 'LightGBM', dir: '0,577', macro: '0,650' },
  { name: 'XGBoost (modèle utilisé)', dir: '0,575', macro: '0,649', chosen: true }
];

/** Explication, en mots simples, du choix des stratégies et du modèle du Signal IA (repliée par défaut). */
function MethodologyPanel() {
  const h3 = 'text-xs font-semibold text-slate-200 mb-1.5';
  return (
    <details className="bg-[#0F172A] border border-[#1E293B] rounded-xl p-3">
      <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-300">
        Pourquoi ces stratégies et ce modèle ?
      </summary>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-3 text-xs text-slate-300">
        <div>
          <h3 className={h3}>Six stratégies, six familles d'idées</h3>
          <ul className="space-y-1">
            {WHY_STRATEGIES.map(([name, why]) => (
              <li key={name}><span className="font-medium text-slate-200">{name}</span> : {why}</li>
            ))}
          </ul>
          <p className="mt-2 text-slate-400">
            Mêmes règles pour toutes : décision à la clôture, exécution à l'ouverture suivante (aucun regard dans le futur),
            frais et écart de prix inclus, validation sur les 30 % de dates les plus récentes (70/30).
          </p>
        </div>
        <div>
          <h3 className={h3}>Pourquoi XGBoost pour le Signal IA</h3>
          <table className="w-full text-left">
            <thead className="text-slate-400">
              <tr>
                <th className="py-1 pr-2 font-medium">Modèle</th>
                <th className="py-1 pr-2 font-medium" title="Capacité à distinguer Achat et Vente (0,5 = hasard).">AUC directionnelle</th>
                <th className="py-1 font-medium" title="AUC moyenne sur les trois classes Vente / Neutre / Achat.">AUC macro</th>
              </tr>
            </thead>
            <tbody>
              {MODEL_COMPARISON.map((m) => (
                <tr key={m.name} className={m.chosen ? 'text-sky-300 font-semibold' : ''}>
                  <td className="py-0.5 pr-2">{m.name}</td>
                  <td className="py-0.5 pr-2">{m.dir}</td>
                  <td className="py-0.5">{m.macro}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-slate-400">
            Mêmes données (88 titres) et mêmes 5 découpes temporelles. XGBoost bat la régression logistique et le Random Forest,
            et fait jeu égal avec LightGBM. Il convient bien à 28 indicateurs de natures différentes, se règle contre le
            surapprentissage et s'explique avec SHAP.
          </p>
        </div>
      </div>
      <p className="mt-3 text-xs text-amber-300/90">
        À lire avec prudence : une AUC de 0,575 est à peine au-dessus du hasard (0,5). Sur BIAT, du 01/07/2020 au 30/12/2022,
        avec les réglages par défaut, le Signal IA a fait 5,5 % contre 84,9 % pour l'achat-conservation. Les résultats ci-dessus s'affichent tels quels.
      </p>
    </details>
  );
}

export default function BacktestPage({ currentUser }) {
  const [catalog, setCatalog] = useState([]);
  const [symbols, setSymbols] = useState([]);
  const [symbol, setSymbol] = useState('BIAT');
  const [startDate, setStartDate] = useState('2020-07-01');
  const [endDate, setEndDate] = useState('');
  const [capital, setCapital] = useState(100000);
  const [commission, setCommission] = useState(0.4);
  const [slippage, setSlippage] = useState(0.1);
  const [selected, setSelected] = useState(DEFAULT_SELECTION);
  const [params, setParams] = useState({});
  const [result, setResult] = useState(null);
  const [focus, setFocus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!currentUser) return;
    getBacktestStrategies().then(setCatalog).catch((e) => setError(e.message));
    getRealSymbols('ALL').then((list) => setSymbols(Array.isArray(list) ? list : [])).catch(() => {});
  }, [currentUser]);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await runBacktest({
        symbol,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        initialCapital: capital,
        commissionPct: commission,
        slippagePct: slippage,
        strategies: catalog.filter((c) => selected.includes(c.type)).map((c) => ({ type: c.type, params: params[c.type] || {} }))
      });
      setResult(data);
      const best = [...data.results].sort((a, b) => (b.metrics.sharpe ?? -99) - (a.metrics.sharpe ?? -99))[0];
      setFocus(best?.key || null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const series = useMemo(() => {
    const list = (result?.results || []).map((r) => ({
      key: r.key,
      label: r.label,
      color: STRATEGY_COLOR[r.type],
      points: r.equity
    }));
    if (result?.benchmarkEquity?.length) {
      list.push({ key: 'BENCHMARK', label: result.benchmarkLabel, color: BENCH_COLOR, points: result.benchmarkEquity });
    }
    return list;
  }, [result]);

  // Verdict simple à partir des résultats déjà calculés : meilleure stratégie (même critère que le focus initial,
  // le ratio de Sharpe), performance du Signal IA, et comparaison honnête avec l'achat-conservation.
  const verdict = useMemo(() => {
    if (!result?.results?.length) return null;
    const bestStrategy = [...result.results].sort((a, b) => (b.metrics.sharpe ?? -99) - (a.metrics.sharpe ?? -99))[0];
    const aiSignal = result.results.find((r) => r.type === 'AI_SIGNAL');
    const buyHold = result.results.find((r) => r.type === 'BUY_AND_HOLD');
    let comparison = null;
    if (aiSignal?.metrics.totalReturn != null && buyHold?.metrics.totalReturn != null) {
      const diff = aiSignal.metrics.totalReturn - buyHold.metrics.totalReturn;
      comparison = Math.abs(diff) < 0.001
        ? "Le Signal IA fait à peu près pareil que l'achat-conservation sur cette période."
        : diff > 0
        ? "Le Signal IA fait mieux que l'achat-conservation sur cette période."
        : "Le Signal IA fait moins bien que l'achat-conservation sur cette période.";
    }
    return { bestStrategy, aiSignal, comparison };
  }, [result]);

  // Meilleure valeur de chaque colonne, pour la mettre en évidence
  const best = useMemo(() => {
    const out = {};
    METRICS.filter((m) => m.better).forEach((m) => {
      const vals = (result?.results || []).map((r) => r.metrics[m.key]).filter((v) => v != null);
      if (vals.length > 1) out[m.key] = m.better > 0 ? Math.max(...vals) : Math.min(...vals);
    });
    return out;
  }, [result]);

  if (!currentUser) {
    return (
      <main className="flex-1 flex items-center justify-center text-sm text-slate-400">
        Connectez-vous pour lancer un backtest.
      </main>
    );
  }

  const focused = result?.results.find((r) => r.key === focus);
  const inputCls = 'w-full bg-[#1E293B] border border-[#334155] rounded px-2 py-1.5 text-sm text-slate-200';

  return (
    <main className="flex-1 overflow-y-auto p-4 space-y-3">
      <PageHeader
        icon={History}
        title="Backtesting & comparaison de stratégies"
        subtitle="Testez une stratégie de trading sur des données passées, sans risquer d'argent réel."
      />

      {error && <div className="text-xs text-rose-400">{error}</div>}

      <MethodologyPanel />

      <div className="grid grid-cols-1 xl:grid-cols-[300px_minmax(0,1fr)] gap-3 items-start">
        {/* ── Paramètres ─────────────────────────────────────────── */}
        <div className="space-y-4">
          <Card title="1. Actif et période">
            <div className="space-y-2 text-xs text-slate-300">
              <label className="block">
                Actif
                <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className={`${inputCls} mt-0.5`}>
                  {(symbols.length ? symbols : [{ ticker: 'BIAT', name: 'BIAT' }]).map((s) => (
                    <option key={s.ticker} value={s.ticker}>{s.ticker} · {s.name}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label>Début<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={`${inputCls} mt-0.5`} /></label>
                <label>Fin<input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={`${inputCls} mt-0.5`} /></label>
              </div>
              <div>
                <div className="mb-1 text-slate-400">Périodes de crise</div>
                <div className="flex flex-wrap gap-1.5">
                  {CRISIS_PERIODS.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      title={c.hint}
                      onClick={() => { setStartDate(c.start); setEndDate(c.end); }}
                      className="px-2 py-1 rounded border border-[#334155] bg-[#1E293B] hover:border-[#38BDF8] text-slate-200"
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-slate-400">
                  Crise de 2008 non disponible (données depuis 2010). Le Signal IA a été entraîné jusqu'en juin 2020 :
                  sur ces crises, il est testé sur des données déjà vues.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label>Capital<input type="number" min="1000" step="1000" value={capital} onChange={(e) => setCapital(Number(e.target.value))} className={`${inputCls} mt-0.5`} /></label>
                <label title="Frais payés au courtier à chaque achat ou vente.">Frais de transaction %<input type="number" min="0" max="5" step="0.05" value={commission} onChange={(e) => setCommission(Number(e.target.value))} className={`${inputCls} mt-0.5`} /></label>
                <label title="Petite différence entre le prix attendu et le prix réellement obtenu à l'exécution.">Coût d'écart de prix (slippage) %<input type="number" min="0" max="5" step="0.05" value={slippage} onChange={(e) => setSlippage(Number(e.target.value))} className={`${inputCls} mt-0.5`} /></label>
              </div>
            </div>
          </Card>

          <Card title="2. Stratégies">
            <div className="space-y-4">
              {catalog.map((c) => (
                <div key={c.type}>
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-200" title={c.description}>
                    <input
                      type="checkbox"
                      checked={selected.includes(c.type)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.type] : s.filter((x) => x !== c.type)))}
                    />
                    <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: STRATEGY_COLOR[c.type] }} />
                    {c.label}
                  </label>
                  {STRATEGY_SIMPLE_DESC[c.type] && (
                    <p className="text-xs text-slate-300 pl-[18px] mt-0.5">{STRATEGY_SIMPLE_DESC[c.type]}</p>
                  )}
                  {selected.includes(c.type) && (
                    <ParamInputs
                      info={c}
                      values={params[c.type] || {}}
                      onChange={(name, v) => setParams((p) => ({ ...p, [c.type]: { ...(p[c.type] || {}), [name]: v } }))}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="text-sm font-semibold uppercase tracking-wide text-slate-300 mt-4 mb-1.5">3. Lancer</div>
            <button
              onClick={run}
              disabled={!selected.length || loading}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-semibold bg-[#38BDF8] text-[#0B1120] disabled:opacity-40"
            >
              {loading ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} />}
              {loading ? 'Calcul en cours…' : 'Lancer le backtest'}
            </button>
          </Card>

          <div className="flex items-start gap-1.5 text-xs text-slate-400 px-1">
            <Info size={13} className="mt-0.5 shrink-0" />
            <span>
              Les décisions sont prises à la clôture et exécutées à l'ouverture suivante, frais et slippage compris.
              Positions acheteuses uniquement (pas de vente à découvert), titres entiers.
            </span>
          </div>
        </div>

        {/* ── Résultats ─────────────────────────────────────────── */}
        <div className="space-y-3 min-w-0">
          {!result && (
            <div className="border border-dashed border-[#1E293B] rounded-xl p-10 text-center flex flex-col items-center gap-2">
              <History size={28} className="text-slate-600" />
              <p className="text-sm text-slate-300">Aucun backtest lancé pour le moment.</p>
              <p className="text-xs text-slate-400 max-w-sm">Suivez les 3 étapes à gauche : choisissez un actif et une période, cochez une ou plusieurs stratégies, puis cliquez sur « Lancer le backtest ».</p>
            </div>
          )}

          {result && (
            <>
              {result.warnings.map((w) => (
                <div key={w} className="flex items-start gap-1.5 text-[13px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {w}
                </div>
              ))}

              <Card
                title={`Valeur du portefeuille · ${result.symbol} · ${result.startDate} → ${result.endDate}`}
                right={<span className="text-xs text-slate-400">{result.tradingDays} séances</span>}
              >
                <div className="flex flex-wrap gap-x-4 gap-y-1 mb-1 text-[13px]">
                  {series.map((s) => (
                    <span key={s.key} className="flex items-center gap-1.5 text-slate-300">
                      <span className="inline-block w-3 h-0.5" style={{ background: s.color }} />{s.label}
                    </span>
                  ))}
                </div>
                <LineChart series={series} valueKey="equity" format={(v) => money(v)} />
              </Card>

              <Card title="Drawdown (perte depuis le plus haut)">
                <LineChart series={series} valueKey="drawdown" height={140} format={(v) => pct(v, 0)} zeroLine />
              </Card>

              {verdict && (verdict.bestStrategy || verdict.aiSignal || verdict.comparison) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {verdict.bestStrategy && (
                    <div className="bg-[#0F172A] border border-[#1E293B] rounded-xl p-4">
                      <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1">
                        <Trophy size={14} className="text-amber-400" /> Meilleure stratégie
                      </div>
                      <div className="text-sm font-medium text-slate-100 truncate">{verdict.bestStrategy.label}</div>
                      <div className={`text-lg font-bold mt-1 ${verdict.bestStrategy.metrics.totalReturn >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {pct(verdict.bestStrategy.metrics.totalReturn)}
                      </div>
                    </div>
                  )}
                  {verdict.aiSignal && (
                    <div className="bg-[#0F172A] border border-[#1E293B] rounded-xl p-4">
                      <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1">
                        <BrainCircuit size={14} className="text-cyan-400" /> Signal IA
                      </div>
                      <div className="text-sm font-medium text-slate-100 truncate">{verdict.aiSignal.label}</div>
                      <div className={`text-lg font-bold mt-1 ${verdict.aiSignal.metrics.totalReturn >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {pct(verdict.aiSignal.metrics.totalReturn)}
                      </div>
                    </div>
                  )}
                  {verdict.comparison && (
                    <div className="bg-[#0F172A] border border-[#1E293B] rounded-xl p-4 flex items-center">
                      <div className="flex items-start gap-1.5 text-sm text-slate-200">
                        <Scale size={16} className="text-slate-400 shrink-0 mt-0.5" />
                        <span>{verdict.comparison}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {result.results.some((r) => r.validation) && (
                <Card title="Cette stratégie est-elle fiable ? Test sur des données jamais vues">
                  <p className="text-[13px] text-slate-300 mb-2">
                    Un bon résultat sur le passé peut être de la chance. On coupe donc la période en deux :
                    les <strong>70 % premiers jours</strong> (référence) et les <strong>30 % derniers</strong> (test), que la stratégie n'a jamais « vus ».
                    Si elle gagne aussi sur le test, elle est plus crédible.
                  </p>
                  <div className="space-y-2">
                    {result.results.filter((r) => r.validation).map((r) => {
                      const v = r.validation;
                      const st = VERDICT_STYLE[v.verdict] || VERDICT_STYLE.A_SURVEILLER;
                      return (
                        <div key={r.key} className="rounded-lg border border-[#1E293B] p-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm text-slate-200 font-medium">
                              <span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: STRATEGY_COLOR[r.type] }} />{r.label}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border text-xs font-bold ${st.cls}`}>{st.label}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 mt-1.5 text-[13px]">
                            <div className="text-slate-400">Référence (70 %) <span className={`font-mono ${v.reference.totalReturn >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pct(v.reference.totalReturn)}</span></div>
                            <div className="text-slate-400">Test (30 %) <span className={`font-mono ${v.test.totalReturn >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pct(v.test.totalReturn)}</span></div>
                          </div>
                          <div className="text-xs text-slate-300 mt-1">{v.message}</div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">
                    Fiable : le test confirme la référence. À surveiller : gagne au test mais moins bien. Fragile : perd au test.
                    Les paramètres sont ceux que vous avez choisis (rien n'est ajusté sur le test).
                  </p>
                </Card>
              )}

              {result.benchmarkLabel && result.results.some((r) => r.benchmark) && (
                <Card title="Et par rapport au marché ?">
                  <p className="text-[13px] text-slate-300 mb-2">
                    Gagner de l'argent ne suffit pas : il faut faire mieux que le marché. On compare chaque stratégie à l'<strong>{result.benchmarkLabel}</strong>
                    {' '}(moyenne de toutes les actions BVMT, courbe jaune), sur la même période.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead className="text-slate-400">
                        <tr>
                          <th className="text-left px-2 py-1">Stratégie</th>
                          <th className="text-right px-2 py-1">Stratégie</th>
                          <th className="text-right px-2 py-1">Marché</th>
                          <th className="text-right px-2 py-1">Écart</th>
                          <th className="text-right px-2 py-1" title="Bêta : 1 = suit le marché, moins de 1 = bouge moins que lui, plus de 1 = bouge plus.">Bêta</th>
                          <th className="text-right px-2 py-1" title="Alpha : gain par an en plus (ou en moins) de ce que le simple suivi du marché explique.">Alpha / an</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.results.filter((r) => r.benchmark).map((r) => {
                          const b = r.benchmark;
                          const strat = r.metrics.totalReturn;
                          return (
                            <tr key={r.key} className="border-t border-[#1E293B] text-slate-300">
                              <td className="px-2 py-1.5 whitespace-nowrap">
                                <span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: STRATEGY_COLOR[r.type] }} />{r.label}
                              </td>
                              <td className="px-2 py-1.5 text-right font-mono">{pct(strat)}</td>
                              <td className="px-2 py-1.5 text-right font-mono">{pct(b.benchmarkReturn)}</td>
                              <td className={`px-2 py-1.5 text-right font-mono font-bold ${b.excessReturn >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                                {b.excessReturn >= 0 ? '+' : ''}{pct(b.excessReturn)}
                              </td>
                              <td className="px-2 py-1.5 text-right font-mono">{num(b.beta)}</td>
                              <td className="px-2 py-1.5 text-right font-mono">{b.alpha == null ? '-' : pct(b.alpha)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">
                    Écart vert = la stratégie bat le marché, rouge = elle fait moins bien. Indice calculé à partir des données disponibles :
                    ce n'est pas le TUNINDEX officiel.
                  </p>
                </Card>
              )}

              <Card title="Comparaison des performances">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead className="text-slate-400">
                      <tr>
                        <th className="text-left px-2 py-1">Stratégie</th>
                        {METRICS.map((m) => <th key={m.key} title={m.hint} className="text-right px-2 py-1 whitespace-nowrap">{m.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {result.results.map((r) => (
                        <tr
                          key={r.key}
                          onClick={() => setFocus(r.key)}
                          className={`border-t border-[#1E293B] text-slate-300 cursor-pointer hover:bg-[#1E293B]/50 ${focus === r.key ? 'bg-[#1E293B]/70' : ''}`}
                        >
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            <span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: STRATEGY_COLOR[r.type] }} />
                            {r.label}
                          </td>
                          {METRICS.map((m) => {
                            const v = r.metrics[m.key];
                            const isBest = best[m.key] != null && v === best[m.key];
                            return (
                              <td key={m.key} className={`px-2 py-1.5 text-right font-mono whitespace-nowrap ${isBest ? 'text-emerald-300 font-bold' : ''}`}>
                                {m.fmt(v)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  En vert : meilleure valeur de la colonne. Montants en devise de l'actif. Cliquez sur une stratégie pour voir ses transactions.
                </p>
              </Card>

              {focused && (
                <Card title={`Transactions · ${focused.label}`} right={<span className="text-xs text-slate-400">{focused.metrics.trades} au total</span>}>
                  {focused.trades.length === 0 ? (
                    <div className="text-xs text-slate-400">Aucune transaction sur la période.</div>
                  ) : (
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-[13px]">
                        <thead className="text-slate-400 sticky top-0 bg-[#0F172A]">
                          <tr>
                            <th className="text-left px-2 py-1">Entrée</th>
                            <th className="text-right px-2 py-1">Prix</th>
                            <th className="text-left px-2 py-1">Sortie</th>
                            <th className="text-right px-2 py-1">Prix</th>
                            <th className="text-right px-2 py-1">Quantité</th>
                            <th className="text-right px-2 py-1" title="Profit & Loss : gain ou perte net réalisé sur cette transaction.">P&L</th>
                            <th className="text-right px-2 py-1">Rendement</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...focused.trades].reverse().map((t) => (
                            <tr key={t.entryDate} className="border-t border-[#1E293B] text-slate-300">
                              <td className="px-2 py-1 font-mono">{t.entryDate}</td>
                              <td className="px-2 py-1 text-right font-mono">{num(t.entryPrice)}</td>
                              <td className="px-2 py-1 font-mono">{t.open ? <span className="text-slate-500">en cours</span> : t.exitDate}</td>
                              <td className="px-2 py-1 text-right font-mono">{num(t.exitPrice)}</td>
                              <td className="px-2 py-1 text-right font-mono">{Number.isInteger(t.quantity) ? t.quantity : t.quantity.toLocaleString('fr-FR', { maximumFractionDigits: 4 })}</td>
                              <td className={`px-2 py-1 text-right font-mono ${t.pnl >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{money(t.pnl)}</td>
                              <td className={`px-2 py-1 text-right font-mono ${t.returnPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pct(t.returnPct)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
