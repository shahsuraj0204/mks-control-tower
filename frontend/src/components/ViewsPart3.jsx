import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Download,
  Eye,
  GitCompare,
  Search,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadCsv, fmtDec, fmtNum } from '../utils/format';
import { KpiCard } from './KpiCard';
import { SortHeader } from './SortHeader';

export function ProcurementPlanView({ skuSummary, filters, onSelectSku }) {
  const [groupDim, setGroupDim] = useState('Product_Family');
  const [localSearch, setLocalSearch] = useState('');
  const [sort, setSort] = useState({ key: 'buffer_units', dir: 'desc' });
  const [limit, setLimit] = useState(60);

  const filteredRows = useMemo(() => {
    const q = (filters.search || localSearch).trim().toLowerCase();
    return skuSummary
      .filter((r) => {
        if (r.fc_units <= 0) return false;
        if (filters.family && r.Product_Family !== filters.family) return false;
        if (filters.sku && r.SKU_ID !== filters.sku) return false;
        if (filters.region && r.Region !== filters.region) return false;
        if (filters.customer && Array.isArray(r.customers) && !r.customers.includes(filters.customer)) return false;
        if (q) {
          const hay = `${r.SKU_ID} ${r.Product_Family} ${r.Region} ${r.Intermittency_Class}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((r) => {
        const bufferUnits = Math.max(0, (r.fc_p90 || 0) - (r.fc_units || 0));
        const bufferPct = r.fc_units > 0 ? (bufferUnits / r.fc_units) * 100 : 0;
        return {
          ...r,
          buffer_units: bufferUnits,
          buffer_pct: bufferPct,
        };
      });
  }, [skuSummary, filters, localSearch]);

  const kpis = useMemo(() => {
    let p50 = 0;
    let p90 = 0;
    let highUnc = 0;
    for (const r of filteredRows) {
      p50 += r.fc_units || 0;
      p90 += r.fc_p90 || 0;
      if ((r.uncertainty_ratio || 0) >= 0.8) highUnc += 1;
    }
    const buffer = Math.max(0, p90 - p50);
    const bufferPct = p50 > 0 ? (buffer / p50) * 100 : 0;
    return { p50, p90, buffer, bufferPct, highUnc };
  }, [filteredRows]);

  const chartData = useMemo(() => {
    const map = new Map();
    for (const r of filteredRows) {
      const key = r[groupDim] || 'Unknown';
      if (!map.has(key)) map.set(key, { name: key, p50: 0, p90: 0 });
      const entry = map.get(key);
      entry.p50 += r.fc_units || 0;
      entry.p90 += r.fc_p90 || 0;
    }
    return Array.from(map.values()).sort((a, b) => b.p90 - a.p90);
  }, [filteredRows, groupDim]);

  const sortedRows = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va || '').localeCompare(String(vb || '')) * dir;
    });
  }, [filteredRows, sort]);

  const toggleSort = (key) => {
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }
    );
  };

  const handleExport = () => {
    downloadCsv(
      'p90_procurement_plan.csv',
      ['SKU_ID', 'Product_Family', 'Region', 'Intermittency_Class', 'P50_Baseline', 'P90_Target', 'Buffer_Units', 'Buffer_Pct'],
      sortedRows.map((r) => [
        r.SKU_ID,
        r.Product_Family,
        r.Region,
        r.Intermittency_Class,
        r.fc_units,
        r.fc_p90,
        r.buffer_units,
        fmtDec(r.buffer_pct, 1),
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">P90 Procurement &amp; Capacity Plan</h2>
          <p className="text-sm text-slate-500">
            19-month supplier capacity commitment targets (P90) vs. median demand (P50) &amp; safety buffers
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          Export Procurement Plan CSV ({fmtNum(sortedRows.length)})
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="P50 Baseline Demand"
          value={fmtNum(kpis.p50)}
          subtext="Expected 19-month volume"
        />
        <KpiCard
          label="P90 Procurement Target"
          value={fmtNum(kpis.p90)}
          subtext="90th percentile capacity plan"
          tone="blue"
          badge="P90 Target"
        />
        <KpiCard
          label="Recommended Buffer"
          value={fmtNum(kpis.buffer)}
          subtext={`+${fmtDec(kpis.bufferPct, 1)}% over P50 baseline`}
          tone="amber"
          icon={ShieldCheck}
        />
        <KpiCard
          label="High-Uncertainty SKUs"
          value={fmtNum(kpis.highUnc)}
          subtext="Uncertainty ratio ≥ 0.80x"
          tone="rose"
          icon={AlertCircle}
        />
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              P50 vs. P90 Procurement Units by {groupDim === 'Product_Family' ? 'Product Family' : 'Region'}
            </h3>
            <p className="text-xs text-slate-500">Comparing median forecast commitment against P90 safety capacity</p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setGroupDim('Product_Family')}
              className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                groupDim === 'Product_Family' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By Family
            </button>
            <button
              type="button"
              onClick={() => setGroupDim('Region')}
              className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                groupDim === 'Region' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By Region
            </button>
          </div>
        </div>
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 11, fill: '#334155' }} />
              <Tooltip formatter={(v) => fmtNum(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="p50" name="P50 Baseline" fill="#64748b" radius={[0, 4, 4, 0]} />
              <Bar dataKey="p90" name="P90 Procurement Target" fill="#2563eb" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 bg-slate-50/60">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search SKU, family, or region..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500">
            Showing <strong className="text-slate-800">{Math.min(limit, sortedRows.length)}</strong> of{' '}
            <strong className="text-slate-800">{fmtNum(sortedRows.length)}</strong> procurement lines · Click row to inspect SKU
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <SortHeader label="SKU" sortKey="SKU_ID" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Family" sortKey="Product_Family" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Region" sortKey="Region" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Class" sortKey="Intermittency_Class" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="P50" sortKey="fc_units" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="P90 Target" sortKey="fc_p90" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="Buffer Units" sortKey="buffer_units" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="Buffer %" sortKey="buffer_pct" currentSort={sort} onSort={toggleSort} align="right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedRows.slice(0, limit).map((r) => (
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
                  <td className="px-4 py-2.5">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {r.Intermittency_Class}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">{fmtNum(r.fc_units)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-blue-700">{fmtNum(r.fc_p90)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-amber-700">
                    +{fmtNum(r.buffer_units)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                    +{fmtDec(r.buffer_pct, 1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {sortedRows.length > limit && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-center">
            <button
              type="button"
              onClick={() => setLimit((l) => l + 100)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Show 100 More ({fmtNum(sortedRows.length - limit)} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function LifecycleAndEvShiftView({ filtersMeta, skuSummary, macroHeatmap, filters, onSelectSku }) {
  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [onlyHandoffs, setOnlyHandoffs] = useState(false);
  const [sort, setSort] = useState({ key: 'fc_units', dir: 'desc' });
  const [limit, setLimit] = useState(60);

  const skuAggMap = useMemo(() => {
    const m = new Map();
    for (const r of skuSummary) {
      if (filters.region && r.Region !== filters.region) continue;
      if (filters.customer && Array.isArray(r.customers) && !r.customers.includes(filters.customer)) continue;
      if (!m.has(r.SKU_ID)) m.set(r.SKU_ID, { hist_units: 0, fc_units: 0 });
      const cur = m.get(r.SKU_ID);
      cur.hist_units += r.hist_units || 0;
      cur.fc_units += r.fc_units || 0;
    }
    return m;
  }, [skuSummary, filters.region, filters.customer]);

  const enrichedSkus = useMemo(() => {
    const q = (filters.search || localSearch).trim().toLowerCase();
    return filtersMeta.skus
      .filter((s) => {
        if (filters.family && s.Product_Family !== filters.family) return false;
        if (filters.sku && s.SKU_ID !== filters.sku) return false;
        if (q) {
          const hay = `${s.SKU_ID} ${s.SKU_Description || ''} ${s.Product_Family} ${s.Powertrain_Application || ''} ${s.Replaces_SKU || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((s) => {
        const agg = skuAggMap.get(s.SKU_ID) || { hist_units: 0, fc_units: 0 };
        return {
          ...s,
          hist_units: agg.hist_units,
          fc_units: agg.fc_units,
        };
      });
  }, [filtersMeta.skus, skuAggMap, filters, localSearch]);

  const kpis = useMemo(() => {
    let active = 0;
    let eol = 0;
    let planned = 0;
    let handoffs = 0;
    for (const s of enrichedSkus) {
      const st = (s.Lifecycle_Status || 'Active').toLowerCase();
      if (st === 'active') active += 1;
      else if (st.includes('eol') || st.includes('discontinued') || st.includes('phase')) eol += 1;
      else if (st.includes('plan')) planned += 1;
      if (s.Replaces_SKU) handoffs += 1;
    }
    return { active, eol, planned, handoffs };
  }, [enrichedSkus]);

  const powertrainFallback = useMemo(() => {
    const map = new Map();
    for (const s of enrichedSkus) {
      const pt = s.Powertrain_Application || 'Universal';
      if (!map.has(pt)) map.set(pt, { powertrain: pt, sku_count: 0, hist_units: 0, fc_units: 0 });
      const entry = map.get(pt);
      entry.sku_count += 1;
      entry.hist_units += s.hist_units;
      entry.fc_units += s.fc_units;
    }
    return Array.from(map.values()).sort((a, b) => b.fc_units - a.fc_units);
  }, [enrichedSkus]);

  const hasPowertrainTrend =
    Array.isArray(macroHeatmap?.powertrain_trend) && macroHeatmap.powertrain_trend.length > 0;

  const displayedSkus = useMemo(() => {
    const rows = enrichedSkus.filter((s) => {
      if (statusFilter) {
        const st = (s.Lifecycle_Status || 'Active').toLowerCase();
        if (statusFilter === 'active' && st !== 'active') return false;
        if (statusFilter === 'eol' && !st.includes('eol') && !st.includes('discontinued') && !st.includes('phase')) return false;
        if (statusFilter === 'planned' && !st.includes('plan')) return false;
      }
      if (onlyHandoffs && !s.Replaces_SKU) return false;
      return true;
    });

    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va || '').localeCompare(String(vb || '')) * dir;
    });
  }, [enrichedSkus, statusFilter, onlyHandoffs, sort]);

  const toggleSort = (key) => {
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }
    );
  };

  const statusBadge = (status) => {
    const st = status || 'Active';
    if (st === 'Active') return 'bg-emerald-50 text-emerald-700';
    if (st === 'Planned') return 'bg-blue-50 text-blue-700';
    return 'bg-rose-50 text-rose-700';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Product Lifecycle &amp; EV Powertrain Shift</h2>
          <p className="text-sm text-slate-500">
            Tracking active portfolio, EOL phase-outs, planned launches &amp; SKU-to-SKU replacement handoffs
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadCsv(
              'lifecycle_handoffs.csv',
              ['SKU_ID', 'Product_Family', 'Powertrain_Application', 'Launch_Date', 'EOL_Date', 'Replaces_SKU', 'Lifecycle_Status', 'Hist_Units', 'Forecast_19M'],
              displayedSkus.map((s) => [
                s.SKU_ID,
                s.Product_Family,
                s.Powertrain_Application,
                s.Launch_Date || '',
                s.EOL_Date || '',
                s.Replaces_SKU || '',
                s.Lifecycle_Status || 'Active',
                s.hist_units,
                s.fc_units,
              ])
            )
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
        >
          <Download className="h-3.5 w-3.5" />
          Export Lifecycle CSV ({fmtNum(displayedSkus.length)})
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Active SKUs"
          value={fmtNum(kpis.active)}
          subtext={statusFilter === 'active' ? 'Click to show all' : 'Click to filter Active'}
          tone="emerald"
          active={statusFilter === 'active'}
          onClick={() => setStatusFilter((cur) => (cur === 'active' ? '' : 'active'))}
        />
        <KpiCard
          label="EOL / Phase-Out"
          value={fmtNum(kpis.eol)}
          subtext={statusFilter === 'eol' ? 'Click to show all' : 'Click to filter EOL/Phase-Out'}
          tone="rose"
          active={statusFilter === 'eol'}
          onClick={() => setStatusFilter((cur) => (cur === 'eol' ? '' : 'eol'))}
        />
        <KpiCard
          label="Planned Launches"
          value={fmtNum(kpis.planned)}
          subtext={statusFilter === 'planned' ? 'Click to show all' : 'Click to filter Planned'}
          tone="blue"
          active={statusFilter === 'planned'}
          onClick={() => setStatusFilter((cur) => (cur === 'planned' ? '' : 'planned'))}
        />
        <KpiCard
          label="Replaces_SKU Handoffs"
          value={fmtNum(kpis.handoffs)}
          subtext={onlyHandoffs ? 'Showing handoffs only' : 'Click to filter handoffs'}
          tone="amber"
          icon={GitCompare}
          active={onlyHandoffs}
          onClick={() => setOnlyHandoffs((cur) => !cur)}
        />
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-emerald-600" />
              {hasPowertrainTrend
                ? 'Powertrain Mix Shift Over Time (EV vs. ICE vs. Universal)'
                : 'Powertrain Application Mix (Historical vs. 19M Forecast Units)'}
            </h3>
            <p className="text-xs text-slate-500">
              {hasPowertrainTrend
                ? 'Monthly demand share evolution across powertrain architectures'
                : 'Portfolio demand volume across EV, ICE, and Universal powertrain components'}
            </p>
          </div>
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {hasPowertrainTrend ? (
              <AreaChart data={macroHeatmap.powertrain_trend} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="Date" tick={{ fontSize: 11, fill: '#64748b' }} minTickGap={24} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip formatter={(v) => fmtNum(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="EV" stackId="1" stroke="#059669" fill="#a7f3d0" />
                <Area type="monotone" dataKey="Universal" stackId="1" stroke="#2563eb" fill="#bfdbfe" />
                <Area type="monotone" dataKey="ICE" stackId="1" stroke="#64748b" fill="#cbd5e1" />
              </AreaChart>
            ) : (
              <BarChart data={powertrainFallback} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="powertrain" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(v) => fmtNum(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="hist_units" name="Historical Units" fill="#0f172a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="fc_units" name="19M Forecast Units" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 bg-slate-50/60">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search SKU, powertrain, or Replaces_SKU..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500">
            Showing <strong className="text-slate-800">{Math.min(limit, displayedSkus.length)}</strong> of{' '}
            <strong className="text-slate-800">{fmtNum(displayedSkus.length)}</strong> SKUs · Click row to inspect SKU
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <SortHeader label="SKU" sortKey="SKU_ID" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Family" sortKey="Product_Family" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Powertrain" sortKey="Powertrain_Application" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Launch" sortKey="Launch_Date" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="EOL" sortKey="EOL_Date" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Replaces SKU" sortKey="Replaces_SKU" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Status" sortKey="Lifecycle_Status" currentSort={sort} onSort={toggleSort} />
                <SortHeader label="Hist Units" sortKey="hist_units" currentSort={sort} onSort={toggleSort} align="right" />
                <SortHeader label="19M Fcst" sortKey="fc_units" currentSort={sort} onSort={toggleSort} align="right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedSkus.slice(0, limit).map((s) => (
                <tr
                  key={s.SKU_ID}
                  onClick={() => onSelectSku && onSelectSku(s.SKU_ID, '')}
                  className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                >
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      {s.SKU_ID}
                      <Eye className="h-3 w-3 opacity-50" />
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{s.Product_Family}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">{s.Powertrain_Application || '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{s.Launch_Date || '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{s.EOL_Date || 'Active'}</td>
                  <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">
                    {s.Replaces_SKU ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectSku && onSelectSku(s.Replaces_SKU, '');
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        {s.Replaces_SKU}
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge(s.Lifecycle_Status)}`}>
                      {s.Lifecycle_Status || 'Active'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">{fmtNum(s.hist_units)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-blue-700">{fmtNum(s.fc_units)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {displayedSkus.length > limit && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-center">
            <button
              type="button"
              onClick={() => setLimit((l) => l + 100)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Show 100 More ({fmtNum(displayedSkus.length - limit)} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
