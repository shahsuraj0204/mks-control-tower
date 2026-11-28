import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  ClipboardList,
  Database,
  GitBranch,
  Layers,
  PackageSearch,
  Sliders,
} from 'lucide-react';
import { FilterBar } from './components/FilterBar';
import { SkuDeepDiveDrawer } from './components/SkuDeepDiveDrawer';
import {
  AnomalyMonitorView,
  DataHealthView,
  DemandExplorerView,
  ExecutiveOverview,
} from './components/ViewsPart1';
import {
  ForecastAccuracyView,
  MacroWhatIfView,
  StockoutsAndExceptionsView,
} from './components/ViewsPart2';
import {
  LifecycleAndEvShiftView,
  ProcurementPlanView,
} from './components/ViewsPart3';

const TABS = [
  { id: 'overview', label: 'Executive Overview', icon: BarChart3 },
  { id: 'health', label: 'Data Health', icon: Database },
  { id: 'explorer', label: 'Demand Explorer', icon: Layers },
  { id: 'anomalies', label: 'Anomaly Monitor', icon: AlertTriangle },
  { id: 'forecast', label: 'Forecast & Accuracy', icon: Activity },
  { id: 'macro', label: 'Macro & What-If', icon: Sliders },
  { id: 'exceptions', label: 'Stockouts & Export', icon: PackageSearch },
  { id: 'procurement', label: 'Procurement Plan', icon: ClipboardList },
  { id: 'lifecycle', label: 'Lifecycle & EV Shift', icon: GitBranch },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [drawerSku, setDrawerSku] = useState(null);
  const [filters, setFilters] = useState({
    family: '',
    sku: '',
    region: '',
    channel: '',
    customer: '',
    search: '',
  });

  const openSkuDrawer = useCallback((skuId, region = '') => {
    if (!skuId) return;
    setDrawerSku({ skuId, region });
  }, []);

  useEffect(() => {
    Promise.all([
      fetch('/data/filters.json').then((r) => r.json()),
      fetch('/data/monthly_cube.json').then((r) => r.json()),
      fetch('/data/data_quality_report.json').then((r) => r.json()),
      fetch('/data/anomalies.json').then((r) => r.json()),
      fetch('/data/backtest_summary.json').then((r) => r.json()),
      fetch('/data/macro_heatmap.json').then((r) => r.json()),
      fetch('/data/sku_summary.json').then((r) => r.json()),
      fetch('/data/stockouts_summary.json').then((r) => r.json()),
    ])
      .then(([filtersMeta, cube, dqReport, anomalies, backtest, macroHeatmap, skuSummary, stockouts]) => {
        setData({ filtersMeta, cube, dqReport, anomalies, backtest, macroHeatmap, skuSummary, stockouts });
      })
      .catch((err) => setError(err.message));
  }, []);

  // Narrow monthly_cube to matching Family+Region pairs when a Customer filter is active
  const scopedCube = useMemo(() => {
    if (!data) return [];
    if (!filters.customer) return data.cube;

    const allowedPairs = new Set();
    for (const r of data.skuSummary) {
      if (Array.isArray(r.customers) && r.customers.includes(filters.customer)) {
        allowedPairs.add(`${r.Product_Family}::${r.Region}`);
      }
    }
    if (allowedPairs.size === 0) {
      for (const a of data.anomalies.records) {
        if (a.Customer_Name === filters.customer) {
          allowedPairs.add(`${a.Product_Family}::${a.Region}`);
        }
      }
    }
    if (allowedPairs.size === 0) return data.cube;
    return data.cube.filter((r) => allowedPairs.has(`${r.Product_Family}::${r.Region}`));
  }, [data, filters.customer]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="rounded-xl border border-rose-200 bg-white p-6 text-center shadow-xs">
          <p className="font-semibold text-rose-700">Failed to load pipeline artifacts</p>
          <p className="mt-1 text-sm text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading Celeris Automobili Control Tower...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-900">
      <header className="relative border-b border-slate-800 bg-slate-950 px-4 sm:px-6 py-4 text-white">
        <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-blue-600 via-cyan-400 to-emerald-500" />
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-bold tracking-wider uppercase">
                Celeris Automobili
              </span>
              <h1 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                Demand Forecasting &amp; Planning Control Tower
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              600 SKUs · 7 Product Families · 6 Global Regions · Horizon: Nov 2026 – May 2028
            </p>
          </div>

          <nav className="flex flex-wrap gap-1.5" aria-label="Control Tower Views">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm ring-1 ring-blue-400/40'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <FilterBar
        filtersMeta={data.filtersMeta}
        filters={filters}
        setFilters={setFilters}
        onInspectSku={openSkuDrawer}
      />

      <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6">
        {activeTab === 'overview' && (
          <ExecutiveOverview cube={scopedCube} filters={filters} setFilters={setFilters} />
        )}
        {activeTab === 'health' && <DataHealthView dqReport={data.dqReport} />}
        {activeTab === 'explorer' && (
          <DemandExplorerView
            skuSummary={data.skuSummary}
            filtersMeta={data.filtersMeta}
            filters={filters}
            setFilters={setFilters}
            onSelectSku={openSkuDrawer}
          />
        )}
        {activeTab === 'anomalies' && (
          <AnomalyMonitorView
            anomalies={data.anomalies}
            filters={filters}
            onSelectSku={openSkuDrawer}
          />
        )}
        {activeTab === 'forecast' && (
          <ForecastAccuracyView
            backtest={data.backtest}
            skuSummary={data.skuSummary}
            filters={filters}
            onSelectSku={openSkuDrawer}
          />
        )}
        {activeTab === 'macro' && (
          <MacroWhatIfView macroHeatmap={data.macroHeatmap} cube={scopedCube} filters={filters} />
        )}
        {activeTab === 'exceptions' && (
          <StockoutsAndExceptionsView
            stockouts={data.stockouts}
            skuSummary={data.skuSummary}
            filters={filters}
            onSelectSku={openSkuDrawer}
          />
        )}
        {activeTab === 'procurement' && (
          <ProcurementPlanView
            skuSummary={data.skuSummary}
            filters={filters}
            onSelectSku={openSkuDrawer}
          />
        )}
        {activeTab === 'lifecycle' && (
          <LifecycleAndEvShiftView
            filtersMeta={data.filtersMeta}
            skuSummary={data.skuSummary}
            macroHeatmap={data.macroHeatmap}
            filters={filters}
            onSelectSku={openSkuDrawer}
          />
        )}
      </main>

      <SkuDeepDiveDrawer
        skuId={drawerSku?.skuId || ''}
        initialRegion={drawerSku?.region || ''}
        onClose={() => setDrawerSku(null)}
        filtersMeta={data.filtersMeta}
        skuSummary={data.skuSummary}
        anomalies={data.anomalies}
        filters={filters}
        setFilters={setFilters}
        onSelectSku={openSkuDrawer}
      />
    </div>
  );
}
