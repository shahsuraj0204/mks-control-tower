import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Database,
  Layers,
  PackageSearch,
  Sliders,
} from 'lucide-react';
import { FilterBar } from './components/FilterBar';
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

const TABS = [
  { id: 'overview', label: 'Executive Overview', icon: BarChart3, part: 'Both' },
  { id: 'health', label: 'Data Health', icon: Database, part: 'Training' },
  { id: 'explorer', label: 'Demand Explorer', icon: Layers, part: 'Training' },
  { id: 'anomalies', label: 'Anomaly Monitor', icon: AlertTriangle, part: 'Training' },
  { id: 'forecast', label: 'Forecast & Accuracy', icon: Activity, part: 'Prediction' },
  { id: 'macro', label: 'Macro & What-If', icon: Sliders, part: 'Expert' },
  { id: 'exceptions', label: 'Stockouts & Export', icon: PackageSearch, part: 'Expert' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({
    family: '',
    sku: '',
    region: '',
    channel: '',
    search: '',
  });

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

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="rounded-xl border border-rose-200 bg-white p-6 text-center shadow-xs">
          <p className="font-semibold text-rose-700">Failed to load pipeline artifacts</p>
          <p className="mt-1 text-sm text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading Control Tower pipeline outputs...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-slate-900 px-6 py-4 text-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-bold tracking-wider uppercase">
                MKS × Celeris
              </span>
              <h1 className="text-lg font-semibold tracking-tight">
                Demand Forecasting & Planning Control Tower
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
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

      <FilterBar filtersMeta={data.filtersMeta} filters={filters} setFilters={setFilters} />

      <main className="mx-auto max-w-[1440px] px-6 py-6">
        {activeTab === 'overview' && <ExecutiveOverview cube={data.cube} filters={filters} />}
        {activeTab === 'health' && <DataHealthView dqReport={data.dqReport} />}
        {activeTab === 'explorer' && (
          <DemandExplorerView
            skuSummary={data.skuSummary}
            filtersMeta={data.filtersMeta}
            filters={filters}
            setFilters={setFilters}
          />
        )}
        {activeTab === 'anomalies' && <AnomalyMonitorView anomalies={data.anomalies} filters={filters} />}
        {activeTab === 'forecast' && <ForecastAccuracyView backtest={data.backtest} />}
        {activeTab === 'macro' && (
          <MacroWhatIfView macroHeatmap={data.macroHeatmap} cube={data.cube} filters={filters} />
        )}
        {activeTab === 'exceptions' && (
          <StockoutsAndExceptionsView
            stockouts={data.stockouts}
            skuSummary={data.skuSummary}
            filters={filters}
          />
        )}
      </main>
    </div>
  );
}
