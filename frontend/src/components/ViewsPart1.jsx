import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiCard } from './KpiCard';

const fmtNum = (n) => Number(n || 0).toLocaleString('en-US');
const fmtUSD = (n) => {
  const v = Number(n || 0);
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(0)}`;
};

export function ExecutiveOverview({ cube, filters }) {
  const [metric, setMetric] = useState('units');

  const { timeline, byFamily, byRegion, byChannel, totals } = useMemo(() => {
    const filtered = cube.filter(
      (r) =>
        (!filters.family || r.Product_Family === filters.family) &&
        (!filters.region || r.Region === filters.region) &&
        (!filters.channel || r.Sales_Channel === filters.channel)
    );

    const byDate = new Map();
    const famMap = new Map();
    const regMap = new Map();
    const chMap = new Map();

    let histUnits = 0;
    let fcUnits = 0;
    let fcP10 = 0;
    let fcP90 = 0;
    let histRev = 0;
    let fcRev = 0;

    for (const r of filtered) {
      if (!byDate.has(r.Date)) {
        byDate.set(r.Date, {
          date: r.Date,
          hist: null,
          forecast: null,
          p10: null,
          p90: null,
          band: null,
          is_forecast: r.is_forecast,
        });
      }
      const d = byDate.get(r.Date);
      const val = metric === 'units' ? r.units : r.revenue;
      if (r.is_forecast) {
        d.forecast = (d.forecast || 0) + val;
        d.p10 = (d.p10 || 0) + (metric === 'units' ? r.p10 : r.revenue * 0.85);
        d.p90 = (d.p90 || 0) + (metric === 'units' ? r.p90 : r.revenue * 1.15);
        fcUnits += r.units;
        fcP10 += r.p10;
        fcP90 += r.p90;
        fcRev += r.revenue;
      } else {
        d.hist = (d.hist || 0) + val;
        histUnits += r.units;
        histRev += r.revenue;
      }

      if (r.is_forecast) {
        famMap.set(r.Product_Family, (famMap.get(r.Product_Family) || 0) + val);
        regMap.set(r.Region, (regMap.get(r.Region) || 0) + val);
        chMap.set(r.Sales_Channel, (chMap.get(r.Sales_Channel) || 0) + val);
      }
    }

    const sortedDates = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    // Bridge last history point to forecast so the line is visually continuous
    for (let i = 0; i < sortedDates.length - 1; i++) {
      if (!sortedDates[i].is_forecast && sortedDates[i + 1].is_forecast) {
        sortedDates[i].forecast = sortedDates[i].hist;
        sortedDates[i].p10 = sortedDates[i].hist;
        sortedDates[i].p90 = sortedDates[i].hist;
      }
    }
    for (const row of sortedDates) {
      if (row.p90 != null && row.p10 != null) {
        row.band = [row.p10, row.p90];
      }
    }

    const toArr = (m) =>
      Array.from(m.entries())
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value);

    return {
      timeline: sortedDates,
      byFamily: toArr(famMap),
      byRegion: toArr(regMap),
      byChannel: toArr(chMap),
      totals: { histUnits, fcUnits, fcP10, fcP90, histRev, fcRev },
    };
  }, [cube, filters, metric]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Executive Overview</h2>
          <p className="text-sm text-slate-500">
            Continuous history (2019-01 → 2026-10) into 19-month forecast (2026-11 → 2028-05)
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setMetric('units')}
            className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
              metric === 'units' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Units
          </button>
          <button
            type="button"
            onClick={() => setMetric('revenue')}
            className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
              metric === 'revenue' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Revenue (USD)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="19-Mo Forecast Units (P50)"
          value={fmtNum(totals.fcUnits)}
          subtext={`P10: ${fmtNum(totals.fcP10)} · P90: ${fmtNum(totals.fcP90)}`}
          tone="blue"
        />
        <KpiCard
          label="19-Mo Forecast Revenue"
          value={fmtUSD(totals.fcRev)}
          subtext="2026-11 → 2028-05"
          tone="emerald"
        />
        <KpiCard
          label="Historical Unconstrained"
          value={fmtNum(totals.histUnits)}
          subtext="Cleaned 2019-01 → 2026-10"
        />
        <KpiCard
          label="Historical Revenue"
          value={fmtUSD(totals.histRev)}
          subtext="Reconciled USD"
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Monthly {metric === 'units' ? 'Unconstrained Demand & Forecast (Units)' : 'Revenue Trend (USD)'}
          </h3>
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
            Forecast starts 2026-11 (P10–P90 band)
          </span>
        </div>
        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={timeline} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} minTickGap={30} />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickFormatter={(v) => (metric === 'units' ? `${(v / 1000).toFixed(0)}k` : fmtUSD(v))}
              />
              <Tooltip
                formatter={(val, name) => [
                  metric === 'units' ? fmtNum(val) : fmtUSD(val),
                  name,
                ]}
              />
              <Legend />
              <ReferenceLine x="2026-11" stroke="#2563eb" strokeDasharray="4 4" label={{ value: 'Forecast', fill: '#2563eb', fontSize: 11 }} />
              <Area
                type="monotone"
                dataKey="p90"
                name="P90 Upper"
                stroke="none"
                fill="#bfdbfe"
                fillOpacity={0.45}
                connectNulls={false}
              />
              <Line
                type="monotone"
                dataKey="hist"
                name="Historical Actuals"
                stroke="#0f172a"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="forecast"
                name="Forecast (P50)"
                stroke="#2563eb"
                strokeWidth={2.5}
                strokeDasharray="6 3"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {[
          { title: 'Forecast Mix by Family', data: byFamily, color: '#0f172a' },
          { title: 'Forecast Mix by Region', data: byRegion, color: '#2563eb' },
          { title: 'Forecast Mix by Channel', data: byChannel, color: '#0d9488' },
        ].map((panel) => (
          <div key={panel.title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">{panel.title}</h3>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={panel.data} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={130}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    formatter={(v) => [metric === 'units' ? fmtNum(v) : fmtUSD(v), 'Forecast']}
                  />
                  <Bar dataKey="value" fill={panel.color} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DataHealthView({ dqReport }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Data Health & Cleaning Audit</h2>
        <p className="text-sm text-slate-500">
          Automated ERP data hygiene: deduplication, date/label normalization, currency reconciliation & macro repair
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Raw Train Rows" value={fmtNum(dqReport.raw_train_rows)} subtext="Original ERP extract" />
        <KpiCard label="Clean Train Rows" value={fmtNum(dqReport.clean_train_rows)} subtext="1 row per Date-SKU-Region" tone="emerald" />
        <KpiCard label="Total Issues Resolved" value={fmtNum(dqReport.total_issues_resolved)} subtext="Across train.csv & macro_indicators.csv" tone="amber" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Rows Affected by Issue Type</h3>
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dqReport.issues} layout="vertical" margin={{ left: 20, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis type="category" dataKey="issue_type" width={220} tick={{ fontSize: 11, fill: '#334155' }} />
              <Tooltip formatter={(v) => [fmtNum(v), 'Rows Affected']} />
              <Bar dataKey="rows_affected" fill="#f59e0b" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">File</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Issue Type</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Rows Affected</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Cleaning Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {dqReport.issues.map((issue) => (
              <tr key={issue.issue_type} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{issue.file}</td>
                <td className="px-4 py-2.5 font-medium text-slate-900">{issue.issue_type}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">{fmtNum(issue.rows_affected)}</td>
                <td className="px-4 py-2.5 text-slate-600">{issue.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DemandExplorerView({ skuSummary, filtersMeta, filters, setFilters }) {
  const skuMetaMap = useMemo(() => {
    const m = new Map();
    for (const s of filtersMeta.skus) m.set(s.SKU_ID, s);
    return m;
  }, [filtersMeta.skus]);

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return skuSummary
      .filter((r) => {
        if (filters.family && r.Product_Family !== filters.family) return false;
        if (filters.sku && r.SKU_ID !== filters.sku) return false;
        if (filters.region && r.Region !== filters.region) return false;
        if (q) {
          const meta = skuMetaMap.get(r.SKU_ID);
          const hay = `${r.SKU_ID} ${meta?.SKU_Description || ''} ${r.Region}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.hist_units - a.hist_units);
  }, [skuSummary, filters, skuMetaMap]);

  const classCounts = useMemo(() => {
    const counts = { Smooth: 0, Erratic: 0, Intermittent: 0, Lumpy: 0, Planned: 0 };
    for (const r of filtered) {
      const k = r.Intermittency_Class || 'Smooth';
      counts[k] = (counts[k] || 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [filtered]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Demand Explorer & Intermittency</h2>
        <p className="text-sm text-slate-500">
          Drill down Family → SKU → Region · Click any row to filter the entire Control Tower to that SKU
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {classCounts.map((c) => (
          <KpiCard key={c.name} label={`${c.name} Series`} value={fmtNum(c.value)} subtext="SKU-Region pairs" />
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">SKU</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Family</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Region</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Lifecycle</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Class</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Zero Mos</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Hist Units</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">19M Fcst</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.slice(0, 60).map((r) => {
              const meta = skuMetaMap.get(r.SKU_ID);
              return (
                <tr
                  key={`${r.SKU_ID}-${r.Region}`}
                  onClick={() => setFilters((f) => ({ ...f, sku: r.SKU_ID, family: r.Product_Family, region: r.Region }))}
                  className="cursor-pointer hover:bg-blue-50/50"
                >
                  <td className="px-4 py-2.5 font-mono text-xs font-medium text-blue-700">{r.SKU_ID}</td>
                  <td className="px-4 py-2.5 text-slate-700">{r.Product_Family}</td>
                  <td className="px-4 py-2.5 text-slate-700">{r.Region}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{meta?.Lifecycle_Status || 'Active'}</td>
                  <td className="px-4 py-2.5">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {r.Intermittency_Class}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">{r.zero_months}/{r.total_months}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">{fmtNum(r.hist_units)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-blue-700">{fmtNum(r.fc_units)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AnomalyMonitorView({ anomalies, filters }) {
  const [selectedType, setSelectedType] = useState('');

  const filteredRecords = useMemo(() => {
    return anomalies.records.filter((r) => {
      if (selectedType && r.Anomaly_Type !== selectedType) return false;
      if (filters.family && r.Product_Family !== filters.family) return false;
      if (filters.sku && r.SKU_ID !== filters.sku) return false;
      if (filters.region && r.Region !== filters.region) return false;
      if (filters.channel && r.Sales_Channel !== filters.channel) return false;
      return true;
    });
  }, [anomalies.records, selectedType, filters]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Anomaly Monitor & Register</h2>
        <p className="text-sm text-slate-500">
          Separating supply stockouts, pre-price-increase forward buying, one-off spikes, and structural drops
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Total Flagged Events" value={fmtNum(anomalies.total_flagged)} subtext="Across 244k clean rows" tone="rose" />
        {anomalies.by_type.map((t) => (
          <div
            key={t.type}
            onClick={() => setSelectedType((cur) => (cur === t.type ? '' : t.type))}
            className={`cursor-pointer rounded-xl border p-4 transition-colors ${
              selectedType === t.type ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{t.type}</p>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 tabular-nums">{fmtNum(t.count)}</p>
            <p className="mt-1 text-xs text-blue-600">{selectedType === t.type ? 'Click to clear' : 'Click to filter'}</p>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Date</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">SKU</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Region</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Type</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Shipped</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Unconstrained</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Reason & Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRecords.slice(0, 80).map((r, i) => (
              <tr key={`${r.Date}-${r.SKU_ID}-${r.Region}-${i}`} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.Date}</td>
                <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900">{r.SKU_ID}</td>
                <td className="px-4 py-2.5 text-slate-700">{r.Region}</td>
                <td className="px-4 py-2.5">
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                    {r.Anomaly_Type}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">{fmtNum(r.Units_Sold)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">{fmtNum(r.Unconstrained_Demand)}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">
                  <div className="font-medium text-slate-800">{r.Anomaly_Reason}</div>
                  <div className="text-slate-500">{r.Anomaly_Action}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
