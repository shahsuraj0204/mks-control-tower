import { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadCsv, fmtDec, fmtDeltaPct, fmtNum, fmtUSD } from '../utils/format';
import { KpiCard } from './KpiCard';
import { SortHeader } from './SortHeader';

// Approximate standard normal CDF for Z-score -> Cycle Service Level %
function zToServiceLevel(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p =
    d *
    t *
    (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  const cdf = z > 0 ? 1 - p : p;
  return (cdf * 100).toFixed(1);
}

export function ForecastAccuracyView({ backtest, skuSummary = [], filters = {}, onSelectSku }) {
  const [breakdownDim, setBreakdownDim] = useState('family');
  const [skuSearch, setSkuSearch] = useState('');
  const [sort, setSort] = useState({ key: 'fc_units', dir: 'desc' });

  const skuForecastRows = useMemo(() => {
    const q = (filters.search || skuSearch).trim().toLowerCase();
    const rows = skuSummary.filter((r) => {
      if (r.fc_units <= 0) return false;
      if (filters.family && r.Product_Family !== filters.family) return false;
      if (filters.sku && r.SKU_ID !== filters.sku) return false;
      if (filters.region && r.Region !== filters.region) return false;
      if (filters.customer && Array.isArray(r.customers) && !r.customers.includes(filters.customer)) return false;
      if (q) {
        const hay = `${r.SKU_ID} ${r.Product_Family} ${r.Region}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va || '').localeCompare(String(vb || '')) * dir;
    });
  }, [skuSummary, filters, skuSearch, sort]);

  const toggleSort = (key) => {
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }
    );
  };

  const chartData = breakdownDim === 'family' ? backtest.by_family : backtest.by_region;
  const chartKey = breakdownDim === 'family' ? 'family' : 'region';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Forecast &amp; Backtest Accuracy</h2>
        <p className="text-sm text-slate-500">
          Rolling-origin 19-month validation ({backtest.val_window}) comparing 2 baselines vs Global LightGBM
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {backtest.models.map((m, idx) => (
          <KpiCard
            key={m.model}
            label={m.model}
            value={`${m.wape}% WAPE`}
            subtext={`Forecast Bias: ${m.bias > 0 ? '+' : ''}${m.bias}%`}
            tone={idx === 2 ? 'emerald' : 'default'}
            badge={idx === 2 ? 'Champion Model' : 'Baseline'}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              WAPE by {breakdownDim === 'family' ? 'Product Family' : 'Global Region'}
            </h3>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setBreakdownDim('family')}
                className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                  breakdownDim === 'family' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Family
              </button>
              <button
                type="button"
                onClick={() => setBreakdownDim('region')}
                className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                  breakdownDim === 'region' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Region
              </button>
            </div>
          </div>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis type="category" dataKey={chartKey} width={145} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend />
                <Bar dataKey="lgb_wape" name="LightGBM WAPE %" fill="#2563eb" radius={[0, 4, 4, 0]} />
                <Bar dataKey="naive_wape" name="Seasonal Naive %" fill="#cbd5e1" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">WAPE by Forecast Horizon (Months 1–19)</h3>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={backtest.by_horizon} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="horizon" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend />
                <Line type="monotone" dataKey="lgb_wape" name="LightGBM WAPE %" stroke="#2563eb" strokeWidth={2.5} />
                <Line type="monotone" dataKey="naive_wape" name="Seasonal Naive %" stroke="#94a3b8" strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Top Model Drivers (Feature Importance)</h3>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={backtest.feature_importance.slice(0, 10)} layout="vertical" margin={{ left: 20, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis type="category" dataKey="feature" width={180} tick={{ fontSize: 11, fill: '#334155' }} />
              <Tooltip />
              <Bar dataKey="importance" fill="#0f172a" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {skuForecastRows.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 bg-slate-50/60">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                SKU-Level 19-Month Forecast &amp; Quantile Bands
              </h3>
              <p className="text-xs text-slate-500">Click any SKU row to inspect full metadata &amp; P10–P90 profile</p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Search SKU or region..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <SortHeader label="SKU" sortKey="SKU_ID" currentSort={sort} onSort={toggleSort} />
                  <SortHeader label="Family" sortKey="Product_Family" currentSort={sort} onSort={toggleSort} />
                  <SortHeader label="Region" sortKey="Region" currentSort={sort} onSort={toggleSort} />
                  <SortHeader label="P10" sortKey="fc_p10" currentSort={sort} onSort={toggleSort} align="right" />
                  <SortHeader label="P50 Forecast" sortKey="fc_units" currentSort={sort} onSort={toggleSort} align="right" />
                  <SortHeader label="P90" sortKey="fc_p90" currentSort={sort} onSort={toggleSort} align="right" />
                  <SortHeader label="Fcst Revenue" sortKey="fc_rev" currentSort={sort} onSort={toggleSort} align="right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {skuForecastRows.slice(0, 40).map((r) => (
                  <tr
                    key={`${r.SKU_ID}-${r.Region}`}
                    onClick={() => onSelectSku && onSelectSku(r.SKU_ID, r.Region)}
                    className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-blue-700">
                      <span className="inline-flex items-center gap-1">
                        {r.SKU_ID}
                        <Eye className="h-3 w-3 opacity-50" />
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{r.Product_Family}</td>
                    <td className="px-4 py-2.5 text-slate-700">{r.Region}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">{fmtNum(r.fc_p10)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {fmtNum(r.fc_units)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-blue-700">{fmtNum(r.fc_p90)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                      {fmtUSD(r.fc_rev)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function MacroWhatIfView({ macroHeatmap, cube, filters }) {
  const [evShiftPct, setEvShiftPct] = useState(0);
  const [macroShockPct, setMacroShockPct] = useState(0);
  const [costPressurePct, setCostPressurePct] = useState(0);
  const [zScore, setZScore] = useState(1.65);

  const applyPreset = (ev, macro, cost, z) => {
    setEvShiftPct(ev);
    setMacroShockPct(macro);
    setCostPressurePct(cost);
    setZScore(z);
  };

  const families = useMemo(
    () => Array.from(new Set(macroHeatmap.rows.map((r) => r.family))).sort(),
    [macroHeatmap.rows]
  );

  const cellMap = useMemo(() => {
    const m = new Map();
    for (const r of macroHeatmap.rows) {
      m.set(`${r.family}::${r.indicator}`, r);
    }
    return m;
  }, [macroHeatmap.rows]);

  const { simTimeline, summary } = useMemo(() => {
    // EV-sensitive families get extra lift/drag from EV Adoption Shift
    const evSensitive = new Set(['Electrical Assemblies', 'Thermal Management', 'Powertrain Components']);
    const baseZ = 1.28; // Baseline 90% service level

    const byDate = new Map();
    let baseUnits = 0;
    let scenUnits = 0;
    let baseRev = 0;
    let scenRev = 0;
    let baseBuffer = 0;
    let scenBuffer = 0;

    for (const r of cube) {
      if (!r.is_forecast) continue;
      if (filters.family && r.Product_Family !== filters.family) continue;
      if (filters.region && r.Region !== filters.region) continue;
      if (filters.channel && r.Sales_Channel !== filters.channel) continue;

      const evWeight = evSensitive.has(r.Product_Family) ? 1.15 : 0.45;
      const multiplier = Math.max(
        0.4,
        1 + (evShiftPct / 100) * evWeight + macroShockPct / 100 - (costPressurePct / 100) * 0.4
      );

      const adjUnits = Math.max(0, Math.round(r.units * multiplier));
      const adjRev = Math.max(0, r.revenue * multiplier);

      // Estimate monthly demand std dev from P90-P10 (approx 2.56 sigma)
      const sigma = Math.max(0, (r.p90 - r.p10) / 2.56);
      const bBuf = Math.round(baseZ * sigma);
      const sBuf = Math.round(zScore * sigma * Math.sqrt(multiplier));

      if (!byDate.has(r.Date)) {
        byDate.set(r.Date, {
          date: r.Date,
          baseline: 0,
          scenario: 0,
          supplyEnvelope: 0,
        });
      }
      const d = byDate.get(r.Date);
      d.baseline += r.units;
      d.scenario += adjUnits;
      d.supplyEnvelope += adjUnits + sBuf;

      baseUnits += r.units;
      scenUnits += adjUnits;
      baseRev += r.revenue;
      scenRev += adjRev;
      baseBuffer += bBuf;
      scenBuffer += sBuf;
    }

    const timeline = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    const unitDeltaPct = baseUnits > 0 ? ((scenUnits - baseUnits) / baseUnits) * 100 : 0;
    const revDelta = scenRev - baseRev;
    const bufferDeltaPct = baseBuffer > 0 ? ((scenBuffer - baseBuffer) / baseBuffer) * 100 : 0;

    return {
      simTimeline: timeline,
      summary: {
        baseUnits,
        scenUnits,
        unitDeltaPct,
        baseRev,
        scenRev,
        revDelta,
        baseBuffer,
        scenBuffer,
        bufferDeltaPct,
        totalPlannedSupply: scenUnits + scenBuffer,
      },
    };
  }, [cube, filters, evShiftPct, macroShockPct, costPressurePct, zScore]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Macro Lead/Lag &amp; What-If Simulator</h2>
          <p className="text-sm text-slate-500">
            Real-time demand, revenue &amp; safety stock stress testing across 19-month forecast horizon
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset(0, 0, 0, 1.65)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Baseline
          </button>
          <button
            type="button"
            onClick={() => applyPreset(15, 5, -5, 1.65)}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            EV Boom
          </button>
          <button
            type="button"
            onClick={() => applyPreset(-5, -10, 10, 1.96)}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 cursor-pointer"
          >
            Macro Downturn
          </button>
          <button
            type="button"
            onClick={() => applyPreset(5, 0, 12, 2.33)}
            className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
          >
            Supply Crunch (99% CSL)
          </button>
        </div>
      </div>

      {/* Real-time Scenario KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Adjusted Forecast Units"
          value={fmtNum(summary.scenUnits)}
          subtext={`Baseline: ${fmtNum(summary.baseUnits)} (${fmtDeltaPct(summary.unitDeltaPct)})`}
          tone="blue"
          badge={fmtDeltaPct(summary.unitDeltaPct)}
          icon={TrendingUp}
        />
        <KpiCard
          label="Adjusted Forecast Revenue"
          value={fmtUSD(summary.scenRev)}
          subtext={`Delta: ${summary.revDelta >= 0 ? '+' : ''}${fmtUSD(summary.revDelta)} vs baseline`}
          tone="emerald"
        />
        <KpiCard
          label="Recommended Safety Stock"
          value={fmtNum(summary.scenBuffer)}
          subtext={`Z=${zScore.toFixed(2)} (${zToServiceLevel(zScore)}% CSL) · ${fmtDeltaPct(summary.bufferDeltaPct)}`}
          tone="amber"
          icon={ShieldCheck}
        />
        <KpiCard
          label="Total Planned Supply"
          value={fmtNum(summary.totalPlannedSupply)}
          subtext="Adjusted P50 + Safety Stock Buffer"
          tone="slate"
        />
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <h3 className="mb-4 text-sm font-semibold text-slate-900">
          Interactive Scenario Controls (2026-11 → 2028-05)
        </h3>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4 mb-6">
          <label className="block rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <div className="flex justify-between text-xs font-semibold text-slate-700 mb-2">
              <span>EV Adoption Shift</span>
              <span className="font-mono text-emerald-700">
                {evShiftPct > 0 ? '+' : ''}
                {evShiftPct}%
              </span>
            </div>
            <input
              type="range"
              min="-20"
              max="25"
              step="1"
              value={evShiftPct}
              onChange={(e) => setEvShiftPct(Number(e.target.value))}
              className="w-full ct-slider"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>-20%</span>
              <span>0%</span>
              <span>+25%</span>
            </div>
          </label>

          <label className="block rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <div className="flex justify-between text-xs font-semibold text-slate-700 mb-2">
              <span>Macro Demand Shock</span>
              <span className="font-mono text-blue-700">
                {macroShockPct > 0 ? '+' : ''}
                {macroShockPct}%
              </span>
            </div>
            <input
              type="range"
              min="-15"
              max="15"
              step="1"
              value={macroShockPct}
              onChange={(e) => setMacroShockPct(Number(e.target.value))}
              className="w-full ct-slider"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>-15%</span>
              <span>0%</span>
              <span>+15%</span>
            </div>
          </label>

          <label className="block rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <div className="flex justify-between text-xs font-semibold text-slate-700 mb-2">
              <span>Raw Material Cost Shock</span>
              <span className="font-mono text-rose-700">
                {costPressurePct > 0 ? '+' : ''}
                {costPressurePct}%
              </span>
            </div>
            <input
              type="range"
              min="-15"
              max="15"
              step="1"
              value={costPressurePct}
              onChange={(e) => setCostPressurePct(Number(e.target.value))}
              className="w-full ct-slider"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>-15%</span>
              <span>0%</span>
              <span>+15%</span>
            </div>
          </label>

          <label className="block rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <div className="flex justify-between text-xs font-semibold text-slate-700 mb-2">
              <span>Safety Stock Z-Score</span>
              <span className="font-mono text-amber-700">
                {zScore.toFixed(2)} ({zToServiceLevel(zScore)}%)
              </span>
            </div>
            <input
              type="range"
              min="1.0"
              max="2.5"
              step="0.05"
              value={zScore}
              onChange={(e) => setZScore(Number(e.target.value))}
              className="w-full ct-slider"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>1.00 (84%)</span>
              <span>1.65 (95%)</span>
              <span>2.50 (99.4%)</span>
            </div>
          </label>
        </div>

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={simTimeline} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip formatter={(v) => fmtNum(v)} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Area
                type="monotone"
                dataKey="supplyEnvelope"
                name="Supply + Safety Stock"
                stroke="#f59e0b"
                strokeWidth={1.5}
                fill="#fef3c7"
                fillOpacity={0.45}
              />
              <Line
                type="monotone"
                dataKey="baseline"
                name="Baseline P50"
                stroke="#64748b"
                strokeDasharray="4 4"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="scenario"
                name="What-If Adjusted Forecast"
                stroke="#2563eb"
                strokeWidth={2.5}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">
          Macro Lead/Lag Heatmap (Best Correlation &amp; Lag in Months)
        </h3>
        <table className="min-w-full text-xs">
          <thead>
            <tr>
              <th className="px-3 py-2 text-left font-semibold text-slate-600">Product Family</th>
              {macroHeatmap.indicators.map((ind) => (
                <th key={ind} className="px-2 py-2 text-center font-semibold text-slate-600">
                  {ind.replace(/_/g, ' ')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {families.map((fam) => (
              <tr key={fam}>
                <td className="px-3 py-2.5 font-medium text-slate-900 whitespace-nowrap">{fam}</td>
                {macroHeatmap.indicators.map((ind) => {
                  const cell = cellMap.get(`${fam}::${ind}`);
                  const corr = cell?.correlation ?? 0;
                  const bg =
                    corr > 0.35
                      ? 'bg-emerald-100 text-emerald-900'
                      : corr < -0.35
                      ? 'bg-rose-100 text-rose-900'
                      : 'bg-slate-50 text-slate-700';
                  return (
                    <td key={ind} className={`px-2 py-2 text-center font-mono tabular-nums ${bg}`}>
                      <div>{corr > 0 ? `+${corr}` : corr}</div>
                      <div className="text-[10px] opacity-70">lag {cell?.best_lag ?? 0}m</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {Array.isArray(macroHeatmap.lag_stability) && macroHeatmap.lag_stability.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Macro Lead/Lag Stability (Early 2019–2022 vs. Recent 2023–2026)
              </h3>
              <p className="text-xs text-slate-500">
                Top macro driver correlation &amp; optimal lag comparison across regimes
              </p>
            </div>
          </div>
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2.5 text-left font-semibold uppercase tracking-wider text-slate-500">Product Family</th>
                <th className="px-3 py-2.5 text-left font-semibold uppercase tracking-wider text-slate-500">Top Indicator</th>
                <th className="px-3 py-2.5 text-right font-semibold uppercase tracking-wider text-slate-500">Early (2019–2022)</th>
                <th className="px-3 py-2.5 text-right font-semibold uppercase tracking-wider text-slate-500">Recent (2023–2026)</th>
                <th className="px-3 py-2.5 text-right font-semibold uppercase tracking-wider text-slate-500">Regime Shift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {macroHeatmap.lag_stability.map((row) => {
                const fam = row.family || row.Product_Family;
                const ind = (row.indicator || row.top_indicator || '').replace(/_/g, ' ');
                const early = Number(row.early_corr ?? row.early_correlation ?? 0);
                const recent = Number(row.recent_corr ?? row.recent_correlation ?? 0);
                const delta = recent - early;
                return (
                  <tr key={`${fam}-${ind}`} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-slate-900 whitespace-nowrap">{fam}</td>
                    <td className="px-3 py-2.5 text-slate-600">{ind || '—'}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {early > 0 ? `+${early.toFixed(2)}` : early.toFixed(2)}
                      {row.early_lag != null && <span className="ml-1 text-[10px] text-slate-400">({row.early_lag}m)</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {recent > 0 ? `+${recent.toFixed(2)}` : recent.toFixed(2)}
                      {row.recent_lag != null && <span className="ml-1 text-[10px] text-slate-400">({row.recent_lag}m)</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          Math.abs(delta) <= 0.15
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function StockoutsAndExceptionsView({ stockouts, skuSummary, filters, onSelectSku }) {
  const [localSearch, setLocalSearch] = useState('');
  const [sort, setSort] = useState({ key: 'uncertainty_ratio', dir: 'desc' });

  const exceptions = useMemo(() => {
    const q = (filters.search || localSearch).trim().toLowerCase();
    const rows = skuSummary.filter((r) => {
      if (filters.family && r.Product_Family !== filters.family) return false;
      if (filters.sku && r.SKU_ID !== filters.sku) return false;
      if (filters.region && r.Region !== filters.region) return false;
      if (filters.customer && Array.isArray(r.customers) && !r.customers.includes(filters.customer)) return false;
      if (r.fc_units <= 0) return false;
      if (q) {
        const hay = `${r.SKU_ID} ${r.Product_Family} ${r.Region} ${r.Intermittency_Class}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va || '').localeCompare(String(vb || '')) * dir;
    });
  }, [skuSummary, filters, localSearch, sort]);

  const toggleSort = (key) => {
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }
    );
  };

  const downloadExceptionsCsv = () => {
    downloadCsv(
      'planner_exceptions_filtered.csv',
      ['SKU_ID', 'Product_Family', 'Region', 'Intermittency_Class', 'Forecast_P10', 'Forecast_P50', 'Forecast_P90', 'Uncertainty_Ratio'],
      exceptions.map((r) => [
        r.SKU_ID,
        r.Product_Family,
        r.Region,
        r.Intermittency_Class,
        r.fc_p10,
        r.fc_units,
        r.fc_p90,
        r.uncertainty_ratio,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Stockouts, Exceptions &amp; Data Export</h2>
          <p className="text-sm text-slate-500">
            Historical lost-sales recovery, P90 procurement buffer exceptions &amp; CSV export
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/data/submission.csv"
            download="submission.csv"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Download submission.csv (58,219 rows)
          </a>
          <button
            type="button"
            onClick={downloadExceptionsCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 cursor-pointer transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Export Filtered Exceptions CSV ({fmtNum(exceptions.length)})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <KpiCard label="Stockout Months" value={fmtNum(stockouts.total_events)} subtext="Logged constraints" tone="rose" />
        <KpiCard label="Requested Units" value={fmtNum(stockouts.total_requested)} subtext="True unconstrained demand" />
        <KpiCard label="Lost Units" value={fmtNum(stockouts.total_lost)} subtext="Unfulfilled demand" tone="amber" />
        <KpiCard label="Avg Fill Rate" value={`${stockouts.avg_fill_rate}%`} subtext="Across stockout events" />
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Lost Units by Shortage Reason</h3>
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stockouts.by_reason} layout="vertical" margin={{ left: 20, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis type="category" dataKey="Reason" width={180} tick={{ fontSize: 11, fill: '#334155' }} />
              <Tooltip formatter={(v) => fmtNum(v)} />
              <Bar dataKey="Lost_Units" fill="#e11d48" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 bg-slate-50/60">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Planner Exception List (P90–P10 Uncertainty Spread)
            </h3>
            <p className="text-xs text-slate-500">
              Showing top {Math.min(60, exceptions.length)} of {fmtNum(exceptions.length)} rows · Click any row to inspect SKU
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search exceptions..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <SortHeader label="SKU" sortKey="SKU_ID" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Family" sortKey="Product_Family" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Region" sortKey="Region" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Class" sortKey="Intermittency_Class" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="P10" sortKey="fc_p10" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="P50" sortKey="fc_units" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="P90 (Safety)" sortKey="fc_p90" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="Spread Ratio" sortKey="uncertainty_ratio" currentSort={sort} onSort={toggleSort} align="right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exceptions.slice(0, 60).map((r) => (
                <tr
                  key={`${r.SKU_ID}-${r.Region}`}
                  onClick={() => onSelectSku && onSelectSku(r.SKU_ID, r.Region)}
                  className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                >
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold text-blue-700">
                    <span className="inline-flex items-center gap-1">
                      {r.SKU_ID}
                      <Eye className="h-3 w-3 opacity-50" />
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">{r.Product_Family}</td>
                  <td className="px-4 py-2.5 text-slate-700">{r.Region}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{r.Intermittency_Class}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">{fmtNum(r.fc_p10)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">{fmtNum(r.fc_units)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-blue-700">{fmtNum(r.fc_p90)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-600">
                    {fmtDec(r.uncertainty_ratio)}x
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
