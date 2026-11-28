import { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadCsv, fmtNum, fmtUSD } from '../utils/format';
import { KpiCard } from './KpiCard';
import { SortHeader } from './SortHeader';

export function ExecutiveOverview({ cube, filters, setFilters }) {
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
    for (let i = 0; i < sortedDates.length - 1; i++) {
      if (!sortedDates[i].is_forecast && sortedDates[i + 1].is_forecast) {
        sortedDates[i].forecast = sortedDates[i].hist;
        sortedDates[i].p10 = sortedDates[i].hist;
        sortedDates[i].p90 = sortedDates[i].hist;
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

  const toggleFilter = (key, value) => {
    if (!setFilters || !value) return;
    setFilters((f) => ({
      ...f,
      [key]: f[key] === value ? '' : value,
      ...(key === 'family' ? { sku: '' } : {}),
    }));
  };

  const mixPanels = [
    {
      key: 'family',
      title: 'Forecast Mix by Family',
      data: byFamily,
      color: '#0f172a',
      activeColor: '#2563eb',
      activeVal: filters.family,
    },
    {
      key: 'region',
      title: 'Forecast Mix by Region',
      data: byRegion,
      color: '#2563eb',
      activeColor: '#1d4ed8',
      activeVal: filters.region,
    },
    {
      key: 'channel',
      title: 'Forecast Mix by Channel',
      data: byChannel,
      color: '#0d9488',
      activeColor: '#0f766e',
      activeVal: filters.channel,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Executive Overview</h2>
          <p className="text-sm text-slate-500">
            Continuous history (2019-01 → 2026-10) into 19-month forecast (2026-11 → 2028-05)
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setMetric('units')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              metric === 'units' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Units
          </button>
          <button
            type="button"
            onClick={() => setMetric('revenue')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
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
          badge="2026-11 → 2028-05"
        />
        <KpiCard
          label="19-Mo Forecast Revenue"
          value={fmtUSD(totals.fcRev)}
          subtext="Projected gross demand value"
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

      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Monthly {metric === 'units' ? 'Unconstrained Demand & Forecast (Units)' : 'Revenue Trend (USD)'}
            </h3>
            <p className="text-xs text-slate-500">
              Solid line: cleaned actuals · Dashed cobalt: P50 median · Shaded band: P10–P90 uncertainty
            </p>
          </div>
          <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
            Forecast starts 2026-11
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
                contentStyle={{
                  borderRadius: '0.75rem',
                  borderColor: '#e2e8f0',
                  fontSize: '12px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                }}
                formatter={(val, name) => [
                  metric === 'units' ? fmtNum(val) : fmtUSD(val),
                  name,
                ]}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <ReferenceLine
                x="2026-11"
                stroke="#2563eb"
                strokeDasharray="4 4"
                label={{ value: 'Forecast Horizon', fill: '#2563eb', fontSize: 11, position: 'insideTopRight' }}
              />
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
                dataKey="p10"
                name="P10 Lower"
                stroke="#93c5fd"
                strokeWidth={1.5}
                strokeDasharray="3 3"
                dot={false}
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
        {mixPanels.map((panel) => (
          <div
            key={panel.key}
            className={`rounded-xl border p-4 shadow-xs transition-colors ${
              panel.activeVal ? 'border-blue-300 bg-blue-50/20' : 'border-slate-200/90 bg-white'
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{panel.title}</h3>
                <p className="text-[11px] text-slate-400">
                  {panel.activeVal ? `Filtered: ${panel.activeVal}` : 'Click any bar to filter dashboard'}
                </p>
              </div>
              {panel.activeVal && (
                <button
                  type="button"
                  onClick={() => toggleFilter(panel.key, panel.activeVal)}
                  className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-800 hover:bg-blue-200 cursor-pointer"
                >
                  Clear <X className="h-3 w-3" />
                </button>
              )}
            </div>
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
                    formatter={(v) => [metric === 'units' ? fmtNum(v) : fmtUSD(v), '19M Forecast']}
                  />
                  <Bar
                    dataKey="value"
                    radius={[0, 4, 4, 0]}
                    className="cursor-pointer"
                    onClick={(entry) => toggleFilter(panel.key, entry?.name)}
                  >
                    {panel.data.map((entry) => {
                      const isSelected = panel.activeVal === entry.name;
                      const isDimmed = Boolean(panel.activeVal && !isSelected);
                      return (
                        <Cell
                          key={entry.name}
                          fill={isSelected ? panel.activeColor : panel.color}
                          fillOpacity={isDimmed ? 0.3 : 0.92}
                        />
                      );
                    })}
                  </Bar>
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
        <h2 className="text-lg font-semibold text-slate-900">Data Health &amp; Cleaning Audit</h2>
        <p className="text-sm text-slate-500">
          Automated ERP data hygiene: deduplication, date/label normalization, currency reconciliation &amp; macro repair
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Raw Train Rows" value={fmtNum(dqReport.raw_train_rows)} subtext="Original ERP extract" />
        <KpiCard
          label="Clean Train Rows"
          value={fmtNum(dqReport.clean_train_rows)}
          subtext="1 row per Date-SKU-Region"
          tone="emerald"
        />
        <KpiCard
          label="Total Issues Resolved"
          value={fmtNum(dqReport.total_issues_resolved)}
          subtext="Across train.csv & macro_indicators.csv"
          tone="amber"
        />
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Rows Affected by Issue Type</h3>
        <div className="h-[290px] w-full">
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

      <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">File</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Issue Type</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">Rows Affected</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Cleaning Action</th>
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

export function DemandExplorerView({ skuSummary, filtersMeta, filters, setFilters, onSelectSku }) {
  const [classFilter, setClassFilter] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [sort, setSort] = useState({ key: 'hist_units', dir: 'desc' });
  const [limit, setLimit] = useState(60);

  const skuMetaMap = useMemo(() => {
    const m = new Map();
    for (const s of filtersMeta.skus) m.set(s.SKU_ID, s);
    return m;
  }, [filtersMeta.skus]);

  const baseFiltered = useMemo(() => {
    const q = (filters.search || localSearch).trim().toLowerCase();
    return skuSummary.filter((r) => {
      if (filters.family && r.Product_Family !== filters.family) return false;
      if (filters.sku && r.SKU_ID !== filters.sku) return false;
      if (filters.region && r.Region !== filters.region) return false;
      if (filters.customer && Array.isArray(r.customers) && !r.customers.includes(filters.customer)) return false;
      if (q) {
        const meta = skuMetaMap.get(r.SKU_ID);
        const hay = `${r.SKU_ID} ${meta?.SKU_Description || ''} ${r.Product_Family} ${r.Region}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [skuSummary, filters, localSearch, skuMetaMap]);

  const classCounts = useMemo(() => {
    const counts = { Smooth: 0, Erratic: 0, Intermittent: 0, Lumpy: 0, Planned: 0 };
    for (const r of baseFiltered) {
      const k = r.Intermittency_Class || 'Smooth';
      counts[k] = (counts[k] || 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [baseFiltered]);

  const sorted = useMemo(() => {
    const rows = classFilter
      ? baseFiltered.filter((r) => (r.Intermittency_Class || 'Smooth') === classFilter)
      : baseFiltered;

    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va || '').localeCompare(String(vb || '')) * dir;
    });
  }, [baseFiltered, classFilter, sort]);

  const toggleSort = (key) => {
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }
    );
  };

  const handleExportCsv = () => {
    downloadCsv(
      'demand_explorer_filtered.csv',
      ['SKU_ID', 'Product_Family', 'Region', 'Lifecycle_Status', 'Intermittency_Class', 'Zero_Months', 'Total_Months', 'Hist_Units', 'Forecast_P50'],
      sorted.map((r) => [
        r.SKU_ID,
        r.Product_Family,
        r.Region,
        skuMetaMap.get(r.SKU_ID)?.Lifecycle_Status || 'Active',
        r.Intermittency_Class,
        r.zero_months,
        r.total_months,
        r.hist_units,
        r.fc_units,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Demand Explorer &amp; Intermittency</h2>
          <p className="text-sm text-slate-500">
            Click any intermittency class card to filter · Click any SKU row to open the Deep-Dive Drawer
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
        >
          <Download className="h-3.5 w-3.5" />
          Export Filtered CSV ({fmtNum(sorted.length)})
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {classCounts.map((c) => (
          <KpiCard
            key={c.name}
            label={`${c.name} Series`}
            value={fmtNum(c.value)}
            subtext={classFilter === c.name ? 'Click to show all' : 'Click to filter'}
            active={classFilter === c.name}
            onClick={() => setClassFilter((cur) => (cur === c.name ? '' : c.name))}
          />
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 bg-slate-50/60">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Filter table by SKU, family, or region..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>
              Showing <strong className="text-slate-800">{Math.min(limit, sorted.length)}</strong> of{' '}
              <strong className="text-slate-800">{fmtNum(sorted.length)}</strong> SKU-Region pairs
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <SortHeader label="SKU" sortKey="SKU_ID" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Family" sortKey="Product_Family" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Region" sortKey="Region" currentSort={sort} onSort={toggleSort} />
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Lifecycle
                </th>
                <SortHeader label="Class" sortKey="Intermittency_Class" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Zero Mos" sortKey="zero_months" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="Hist Units" sortKey="hist_units" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="19M Fcst" sortKey="fc_units" currentSort={sort} onSort={toggleSort} align="right" />
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sorted.slice(0, limit).map((r) => {
                const meta = skuMetaMap.get(r.SKU_ID);
                return (
                  <tr
                    key={`${r.SKU_ID}-${r.Region}`}
                    onClick={() => onSelectSku && onSelectSku(r.SKU_ID, r.Region)}
                    className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-blue-700">
                      {r.SKU_ID}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{r.Product_Family}</td>
                    <td className="px-4 py-2.5 text-slate-700">{r.Region}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{meta?.Lifecycle_Status || 'Active'}</td>
                    <td className="px-4 py-2.5">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {r.Intermittency_Class}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">
                      {r.zero_months}/{r.total_months}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                      {fmtNum(r.hist_units)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {fmtNum(r.fc_units)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFilters((f) => ({
                            ...f,
                            sku: r.SKU_ID,
                            family: r.Product_Family,
                            region: r.Region,
                          }));
                        }}
                        title="Filter global dashboard to this SKU & Region"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:text-blue-700 cursor-pointer"
                      >
                        <Sparkles className="h-3 w-3" />
                        Slice
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {sorted.length > limit && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-center">
            <button
              type="button"
              onClick={() => setLimit((l) => l + 100)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Show 100 More ({fmtNum(sorted.length - limit)} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function AnomalyMonitorView({ anomalies, filters, onSelectSku }) {
  const [selectedType, setSelectedType] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [sort, setSort] = useState({ key: 'Date', dir: 'desc' });

  const filteredRecords = useMemo(() => {
    const q = (filters.search || localSearch).trim().toLowerCase();
    const rows = anomalies.records.filter((r) => {
      if (selectedType && r.Anomaly_Type !== selectedType) return false;
      if (filters.family && r.Product_Family !== filters.family) return false;
      if (filters.sku && r.SKU_ID !== filters.sku) return false;
      if (filters.region && r.Region !== filters.region) return false;
      if (filters.channel && r.Sales_Channel !== filters.channel) return false;
      if (filters.customer && r.Customer_Name !== filters.customer) return false;
      if (q) {
        const hay = `${r.SKU_ID} ${r.Customer_Name || ''} ${r.Anomaly_Reason} ${r.Region}`.toLowerCase();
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
  }, [anomalies.records, selectedType, filters, localSearch, sort]);

  const toggleSort = (key) => {
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Anomaly Monitor &amp; Register</h2>
          <p className="text-sm text-slate-500">
            Separating supply stockouts, forward buying, one-off spikes &amp; structural drops · Click any row to inspect SKU
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadCsv(
              'anomaly_register_filtered.csv',
              ['Date', 'SKU_ID', 'Product_Family', 'Region', 'Customer_Name', 'Anomaly_Type', 'Units_Sold', 'Unconstrained_Demand', 'Anomaly_Reason'],
              filteredRecords.map((r) => [
                r.Date,
                r.SKU_ID,
                r.Product_Family,
                r.Region,
                r.Customer_Name,
                r.Anomaly_Type,
                r.Units_Sold,
                r.Unconstrained_Demand,
                r.Anomaly_Reason,
              ])
            )
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
        >
          <Download className="h-3.5 w-3.5" />
          Export Anomalies CSV ({fmtNum(filteredRecords.length)})
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          label="Total Flagged Events"
          value={fmtNum(anomalies.total_flagged)}
          subtext="Across 244k clean rows"
          tone="rose"
        />
        {anomalies.by_type.map((t) => (
          <KpiCard
            key={t.type}
            label={t.type}
            value={fmtNum(t.count)}
            subtext={selectedType === t.type ? 'Click to clear' : 'Click to filter'}
            active={selectedType === t.type}
            onClick={() => setSelectedType((cur) => (cur === t.type ? '' : t.type))}
          />
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 bg-slate-50/60">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search SKU, customer, or reason..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500">
            Showing <strong className="text-slate-800">{Math.min(100, filteredRecords.length)}</strong> of{' '}
            <strong className="text-slate-800">{fmtNum(filteredRecords.length)}</strong> register events
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <SortHeader label="Date" sortKey="Date" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="SKU" sortKey="SKU_ID" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Region" sortKey="Region" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Type" sortKey="Anomaly_Type" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Shipped" sortKey="Units_Sold" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="Unconstrained" sortKey="Unconstrained_Demand" currentSort={sort} onSort={toggleSort} align="right" />
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Reason &amp; Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.slice(0, 100).map((r, i) => (
                <tr
                  key={`${r.Date}-${r.SKU_ID}-${r.Region}-${i}`}
                  onClick={() => onSelectSku && onSelectSku(r.SKU_ID, r.Region)}
                  className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                >
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{r.Date}</td>
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      {r.SKU_ID}
                      <Eye className="h-3 w-3 opacity-50" />
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{r.Region}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                      {r.Anomaly_Type}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                    {fmtNum(r.Units_Sold)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {fmtNum(r.Unconstrained_Demand)}
                  </td>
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
    </div>
  );
}
