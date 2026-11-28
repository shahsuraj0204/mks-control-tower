import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiCard } from './KpiCard';

const fmtNum = (n) => Number(n || 0).toLocaleString('en-US');

export function ForecastAccuracyView({ backtest }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Forecast & Backtest Accuracy</h2>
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
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">WAPE by Product Family (LightGBM vs Naive)</h3>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={backtest.by_family} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis type="category" dataKey="family" width={145} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend />
                <Bar dataKey="lgb_wape" name="LightGBM WAPE %" fill="#2563eb" radius={[0, 4, 4, 0]} />
                <Bar dataKey="naive_wape" name="Seasonal Naive %" fill="#cbd5e1" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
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

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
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
    </div>
  );
}

export function MacroWhatIfView({ macroHeatmap, cube, filters }) {
  const [pmiDelta, setPmiDelta] = useState(0);
  const [evDelta, setEvDelta] = useState(0);
  const [costDelta, setCostDelta] = useState(0);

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

  const simTimeline = useMemo(() => {
    const multiplier = 1 + pmiDelta * 0.014 + evDelta * 0.008 - costDelta * 0.006;
    const byDate = new Map();
    for (const r of cube) {
      if (!r.is_forecast) continue;
      if (filters.family && r.Product_Family !== filters.family) continue;
      if (filters.region && r.Region !== filters.region) continue;
      if (filters.channel && r.Sales_Channel !== filters.channel) continue;
      if (!byDate.has(r.Date)) byDate.set(r.Date, { date: r.Date, baseline: 0, scenario: 0 });
      const d = byDate.get(r.Date);
      d.baseline += r.units;
      d.scenario += Math.max(0, Math.round(r.units * multiplier));
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [cube, filters, pmiDelta, evDelta, costDelta]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Macro Lead/Lag & What-If Simulator</h2>
        <p className="text-sm text-slate-500">
          Expert View: Cross-correlation lag structure (0–6 months) + live macro stress testing
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="mb-4 text-sm font-semibold text-slate-900">Interactive Macro Scenario Simulator (2026-11 → 2028-05)</h3>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 mb-6">
          <label className="block">
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <span>ISM Manufacturing PMI Shock</span>
              <span className="font-mono">{pmiDelta > 0 ? '+' : ''}{pmiDelta} pts</span>
            </div>
            <input type="range" min="-6" max="6" step="1" value={pmiDelta} onChange={(e) => setPmiDelta(Number(e.target.value))} className="w-full accent-blue-600" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <span>EV Adoption Acceleration</span>
              <span className="font-mono">{evDelta > 0 ? '+' : ''}{evDelta}%</span>
            </div>
            <input type="range" min="-15" max="15" step="1" value={evDelta} onChange={(e) => setEvDelta(Number(e.target.value))} className="w-full accent-emerald-600" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <span>Raw Material Cost Spike</span>
              <span className="font-mono">{costDelta > 0 ? '+' : ''}{costDelta}%</span>
            </div>
            <input type="range" min="-15" max="15" step="1" value={costDelta} onChange={(e) => setCostDelta(Number(e.target.value))} className="w-full accent-amber-600" />
          </label>
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={simTimeline}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip formatter={(v) => fmtNum(v)} />
              <Legend />
              <Line type="monotone" dataKey="baseline" name="Baseline P50" stroke="#64748b" strokeDasharray="4 4" strokeWidth={2} />
              <Line type="monotone" dataKey="scenario" name="What-If Scenario" stroke="#2563eb" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Macro Lead/Lag Heatmap (Best Correlation & Lag in Months)</h3>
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
    </div>
  );
}

export function StockoutsAndExceptionsView({ stockouts, skuSummary, filters }) {
  const exceptions = useMemo(() => {
    return skuSummary
      .filter((r) => {
        if (filters.family && r.Product_Family !== filters.family) return false;
        if (filters.sku && r.SKU_ID !== filters.sku) return false;
        if (filters.region && r.Region !== filters.region) return false;
        return r.fc_units > 0;
      })
      .sort((a, b) => b.uncertainty_ratio - a.uncertainty_ratio)
      .slice(0, 50);
  }, [skuSummary, filters]);

  const downloadExceptionsCsv = () => {
    const header = 'SKU_ID,Product_Family,Region,Intermittency_Class,Forecast_P10,Forecast_P50,Forecast_P90,Uncertainty_Ratio\n';
    const body = exceptions
      .map((r) => `${r.SKU_ID},"${r.Product_Family}","${r.Region}",${r.Intermittency_Class},${r.fc_p10},${r.fc_units},${r.fc_p90},${r.uncertainty_ratio}`)
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'planner_exceptions_p90.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Stockouts, Exceptions & Data Export</h2>
          <p className="text-sm text-slate-500">
            Historical lost-sales recovery, P90 procurement buffer exceptions & submission download
          </p>
        </div>
        <div className="flex items-center gap-2">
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export Filtered Exceptions
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <KpiCard label="Stockout Months" value={fmtNum(stockouts.total_events)} subtext="Logged constraints" tone="rose" />
        <KpiCard label="Requested Units" value={fmtNum(stockouts.total_requested)} subtext="True unconstrained demand" />
        <KpiCard label="Lost Units" value={fmtNum(stockouts.total_lost)} subtext="Unfulfilled demand" tone="amber" />
        <KpiCard label="Avg Fill Rate" value={`${stockouts.avg_fill_rate}%`} subtext="Across stockout events" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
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

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">Planner Exception List (Highest P90–P10 Uncertainty Spread)</h3>
        </div>
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">SKU</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Family</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Region</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Class</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">P10</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">P50</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">P90 (Safety)</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Spread Ratio</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {exceptions.map((r) => (
              <tr key={`${r.SKU_ID}-${r.Region}`} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900">{r.SKU_ID}</td>
                <td className="px-4 py-2.5 text-slate-700">{r.Product_Family}</td>
                <td className="px-4 py-2.5 text-slate-700">{r.Region}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{r.Intermittency_Class}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">{fmtNum(r.fc_p10)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">{fmtNum(r.fc_units)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-blue-700">{fmtNum(r.fc_p90)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-600">{r.uncertainty_ratio}x</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
