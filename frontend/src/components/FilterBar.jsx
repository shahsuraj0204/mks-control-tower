import { RotateCcw, Search } from 'lucide-react';

export function FilterBar({ filtersMeta, filters, setFilters }) {
  const availableSkus = filtersMeta.skus.filter(
    (s) => !filters.family || s.Product_Family === filters.family
  );

  const reset = () =>
    setFilters({
      family: '',
      sku: '',
      region: '',
      channel: '',
      search: '',
    });

  const hasActive =
    filters.family || filters.sku || filters.region || filters.channel || filters.search;

  return (
    <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur px-6 py-3">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-[260px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            placeholder="Search SKU or description..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          aria-label="Product Family"
          value={filters.family}
          onChange={(e) => setFilters((f) => ({ ...f, family: e.target.value, sku: '' }))}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="">All Families ({filtersMeta.families.length})</option>
          {filtersMeta.families.map((fam) => (
            <option key={fam} value={fam}>
              {fam}
            </option>
          ))}
        </select>

        <select
          aria-label="SKU"
          value={filters.sku}
          onChange={(e) => setFilters((f) => ({ ...f, sku: e.target.value }))}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 max-w-[220px] focus:border-blue-500 focus:outline-none"
        >
          <option value="">All SKUs ({availableSkus.length})</option>
          {availableSkus.map((s) => (
            <option key={s.SKU_ID} value={s.SKU_ID}>
              {s.SKU_ID} — {s.SKU_Description}
            </option>
          ))}
        </select>

        <select
          aria-label="Region"
          value={filters.region}
          onChange={(e) => setFilters((f) => ({ ...f, region: e.target.value }))}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="">All Regions ({filtersMeta.regions.length})</option>
          {filtersMeta.regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          aria-label="Sales Channel"
          value={filters.channel}
          onChange={(e) => setFilters((f) => ({ ...f, channel: e.target.value }))}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="">All Channels ({filtersMeta.channels.length})</option>
          {filtersMeta.channels.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        {hasActive && (
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
