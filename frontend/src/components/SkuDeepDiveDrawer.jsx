import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Cpu,
  Filter,
  Layers,
  Package,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fmtDec, fmtNum, fmtUSD } from '../utils/format';

export function SkuDeepDiveDrawer({
  skuId,
  initialRegion = '',
  onClose,
  filtersMeta,
  skuSummary,
  anomalies,
  filters,
  setFilters,
  onSelectSku,
}) {
  const [regionFocus, setRegionFocus] = useState(initialRegion);

  useEffect(() => {
    setRegionFocus(initialRegion);
  }, [skuId, initialRegion]);

  useEffect(() => {
    if (!skuId) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [skuId, onClose]);

  const meta = useMemo(
    () => filtersMeta.skus.find((s) => s.SKU_ID === skuId) || null,
    [filtersMeta.skus, skuId]
  );

  const regionalRows = useMemo(
    () =>
      skuSummary
        .filter((r) => r.SKU_ID === skuId)
        .sort((a, b) => b.fc_units - a.fc_units),
    [skuSummary, skuId]
  );

  const activeRows = useMemo(
    () => (regionFocus ? regionalRows.filter((r) => r.Region === regionFocus) : regionalRows),
    [regionalRows, regionFocus]
  );

  const totals = useMemo(() => {
    const agg = {
      histUnits: 0,
      shippedUnits: 0,
      histRev: 0,
      fcUnits: 0,
      fcP10: 0,
      fcP90: 0,
      fcRev: 0,
      stockoutMonths: 0,
      zeroMonths: 0,
      totalMonths: 0,
    };
    for (const r of activeRows) {
      agg.histUnits += r.hist_units || 0;
      agg.shippedUnits += r.shipped_units || 0;
      agg.histRev += r.hist_rev || 0;
      agg.fcUnits += r.fc_units || 0;
      agg.fcP10 += r.fc_p10 || 0;
      agg.fcP90 += r.fc_p90 || 0;
      agg.fcRev += r.fc_rev || 0;
      agg.stockoutMonths += r.stockout_months || 0;
      agg.zeroMonths += r.zero_months || 0;
      agg.totalMonths += r.total_months || 0;
    }
    const fillRate = agg.histUnits > 0 ? (agg.shippedUnits / agg.histUnits) * 100 : 100;
    const spreadRatio = agg.fcUnits > 0 ? (agg.fcP90 - agg.fcP10) / agg.fcUnits : 0;
    return { ...agg, fillRate, spreadRatio };
  }, [activeRows]);

  const primaryClassRow = activeRows[0] || regionalRows[0];

  const skuAnomalies = useMemo(() => {
    return anomalies.records
      .filter((a) => a.SKU_ID === skuId && (!regionFocus || a.Region === regionFocus))
      .slice(0, 25);
  }, [anomalies.records, skuId, regionFocus]);

  if (!skuId) return null;

  const isGloballyFiltered = filters.sku === skuId;

  const lifecycleTone = {
    Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Phase-Out': 'bg-amber-50 text-amber-700 border-amber-200',
    EOL: 'bg-rose-50 text-rose-700 border-rose-200',
    Planned: 'bg-blue-50 text-blue-700 border-blue-200',
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`SKU Deep Dive: ${skuId}`}>
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />

      <aside className="relative z-10 flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl border-l border-slate-200">
        {/* Header */}
        <div className="border-b border-slate-200 bg-slate-950 px-6 py-4 text-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-blue-600 px-2 py-0.5 font-mono text-xs font-bold tracking-wide">
                  {skuId}
                </span>
                {meta?.Lifecycle_Status && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      lifecycleTone[meta.Lifecycle_Status] || 'bg-slate-800 text-slate-200 border-slate-700'
                    }`}
                  >
                    {meta.Lifecycle_Status}
                  </span>
                )}
                {meta?.Business_Unit && (
                  <span className="text-xs text-slate-400">{meta.Business_Unit}</span>
                )}
              </div>
              <h2 className="mt-1.5 text-base font-semibold text-white">
                {meta?.SKU_Description || 'SKU Deep-Dive Inspection'}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isGloballyFiltered) {
                    setFilters((f) => ({ ...f, sku: '' }));
                  } else {
                    setFilters((f) => ({
                      ...f,
                      sku: skuId,
                      family: meta?.Product_Family || f.family,
                      region: regionFocus || f.region,
                    }));
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isGloballyFiltered
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Filter className="h-3.5 w-3.5" />
                {isGloballyFiltered ? 'Filtered Globally' : 'Filter Dashboard'}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Region pills inside drawer */}
          {regionalRows.length > 1 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400 mr-1">Region Scope:</span>
              <button
                type="button"
                onClick={() => setRegionFocus('')}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                  !regionFocus
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                All Regions ({regionalRows.length})
              </button>
              {regionalRows.map((r) => (
                <button
                  key={r.Region}
                  type="button"
                  onClick={() => setRegionFocus(r.Region)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                    regionFocus === r.Region
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {r.Region}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
          {/* Metadata Grid */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Engineering &amp; Planning Metadata
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="flex items-center gap-1 text-slate-400">
                  <Layers className="h-3 w-3" />
                  <span>Product Family</span>
                </div>
                <p className="mt-1 font-semibold text-slate-900">{meta?.Product_Family || primaryClassRow?.Product_Family || '—'}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="flex items-center gap-1 text-slate-400">
                  <Cpu className="h-3 w-3" />
                  <span>Powertrain</span>
                </div>
                <p className="mt-1 font-semibold text-slate-900">{meta?.Powertrain_Application || '—'}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="flex items-center gap-1 text-slate-400">
                  <Package className="h-3 w-3" />
                  <span>Size Class</span>
                </div>
                <p className="mt-1 font-semibold text-slate-900">{meta?.Size_Class || '—'}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="flex items-center gap-1 text-slate-400">
                  <Calendar className="h-3 w-3" />
                  <span>Launch → EOL</span>
                </div>
                <p className="mt-1 font-mono font-semibold text-slate-900">
                  {meta?.Launch_Date || '—'} → {meta?.EOL_Date || 'Active'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-slate-400">Intermittency Class</div>
                <p className="mt-1 font-semibold text-slate-900">
                  {primaryClassRow?.Intermittency_Class || '—'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-slate-400">ADI / CV²</div>
                <p className="mt-1 font-mono font-semibold text-slate-900">
                  {primaryClassRow ? `${fmtDec(primaryClassRow.adi)} / ${fmtDec(primaryClassRow.cv2)}` : '—'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-slate-400">Zero Demand Months</div>
                <p className="mt-1 font-mono font-semibold text-slate-900">
                  {totals.zeroMonths} / {totals.totalMonths}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-slate-400">Replaces SKU</div>
                {meta?.Replaces_SKU ? (
                  <button
                    type="button"
                    onClick={() => onSelectSku && onSelectSku(meta.Replaces_SKU, '')}
                    className="mt-1 inline-flex items-center gap-1 font-mono font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    {meta.Replaces_SKU}
                    <ArrowRight className="h-3 w-3" />
                  </button>
                ) : (
                  <p className="mt-1 font-semibold text-slate-500">None</p>
                )}
              </div>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Hist. Units</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{fmtNum(totals.histUnits)}</p>
              <p className="text-xs text-slate-500">{fmtUSD(totals.histRev)}</p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">19M Fcst (P50)</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{fmtNum(totals.fcUnits)}</p>
              <p className="text-xs text-blue-700">{fmtUSD(totals.fcRev)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">P10–P90 Band</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                {fmtNum(totals.fcP10)} – {fmtNum(totals.fcP90)}
              </p>
              <p className="text-xs text-slate-500">Spread: {fmtDec(totals.spreadRatio)}x</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">Stockout Mos</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{fmtNum(totals.stockoutMonths)}</p>
              <p className="text-xs text-slate-600">Fill Rate: {fmtDec(totals.fillRate, 1)}%</p>
            </div>
          </div>

          {/* Regional Forecast & Uncertainty Chart */}
          {regionalRows.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                Regional Demand &amp; P10–P90 Uncertainty Profile
              </h3>
              <p className="text-xs text-slate-500 mb-3">
                Historical unconstrained units vs. 19-month forecast quantiles by region
              </p>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={regionalRows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="Region" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip formatter={(v) => fmtNum(v)} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="hist_units" name="Hist. Units" fill="#0f172a" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="fc_p10" name="Fcst P10" fill="#93c5fd" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="fc_units" name="Fcst P50" fill="#2563eb" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="fc_p90" name="Fcst P90" fill="#1e3a8a" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Stockout & Anomaly History */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Stockout &amp; Anomaly History ({skuAnomalies.length})
                </h3>
              </div>
              <span className="text-xs text-slate-500">Top flagged events for {skuId}</span>
            </div>
            {skuAnomalies.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No flagged anomaly or stockout records in the sample register for this selection.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold uppercase text-slate-500">Date</th>
                      <th className="px-3 py-2 text-left font-semibold uppercase text-slate-500">Region</th>
                      <th className="px-3 py-2 text-left font-semibold uppercase text-slate-500">Type</th>
                      <th className="px-3 py-2 text-right font-semibold uppercase text-slate-500">Shipped</th>
                      <th className="px-3 py-2 text-right font-semibold uppercase text-slate-500">Unconstr.</th>
                      <th className="px-3 py-2 text-left font-semibold uppercase text-slate-500">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {skuAnomalies.map((a, idx) => (
                      <tr key={`${a.Date}-${a.Region}-${idx}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">{a.Date}</td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{a.Region}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                            {a.Anomaly_Type}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                          {fmtNum(a.Units_Sold)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {fmtNum(a.Unconstrained_Demand)}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{a.Anomaly_Reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
