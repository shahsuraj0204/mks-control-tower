import { Eye, Filter, RotateCcw, Search, X } from 'lucide-react';

export function FilterBar({ filtersMeta, filters, setFilters, onInspectSku }) {
  const availableSkus = filtersMeta.skus.filter(
    (s) => !filters.family || s.Product_Family === filters.family
  );

  const reset = () =>
    setFilters({
      family: '',
      sku: '',
      region: '',
      channel: '',
      customer: '',
      search: '',
    });

  const activePills = [
    filters.family && {
      key: 'family',
      label: 'Family',
      value: filters.family,
      clear: () => setFilters((f) => ({ ...f, family: '', sku: '' })),
    },
    filters.sku && {
      key: 'sku',
      label: 'SKU',
      value: filters.sku,
      clear: () => setFilters((f) => ({ ...f, sku: '' })),
    },
    filters.region && {
      key: 'region',
      label: 'Region',
      value: filters.region,
      clear: () => setFilters((f) => ({ ...f, region: '' })),
    },
    filters.channel && {
      key: 'channel',
      label: 'Channel',
      value: filters.channel,
      clear: () => setFilters((f) => ({ ...f, channel: '' })),
    },
    filters.customer && {
      key: 'customer',
      label: 'Customer',
      value: filters.customer,
      clear: () => setFilters((f) => ({ ...f, customer: '' })),
    },
    filters.search && {
      key: 'search',
      label: 'Search',
      value: `"${filters.search}"`,
      clear: () => setFilters((f) => ({ ...f, search: '' })),
    },
  ].filter(Boolean);

  return (
    <div className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-md px-4 sm:px-6 py-3 shadow-2xs">
      <div className="mx-auto max-w-[1440px] space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="hidden items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 xl:flex mr-1">
            <Filter className="h-3.5 w-3.5" />
            <span>Slice</span>
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-[260px]">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Search SKU or description..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition-colors"
            />
            {filters.search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setFilters((f) => ({ ...f, search: '' }))}
                className="absolute right-2 top-2 rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Product Family"
            value={filters.family}
            onChange={(e) => setFilters((f) => ({ ...f, family: e.target.value, sku: '' }))}
            className={`rounded-lg border px-3 py-1.5 text-xs sm:text-sm focus:border-blue-500 focus:outline-none transition-colors ${
              filters.family
                ? 'border-blue-300 bg-blue-50/60 font-medium text-blue-900'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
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
            className={`rounded-lg border px-3 py-1.5 text-xs sm:text-sm max-w-[220px] focus:border-blue-500 focus:outline-none transition-colors ${
              filters.sku
                ? 'border-blue-300 bg-blue-50/60 font-medium text-blue-900'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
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
            className={`rounded-lg border px-3 py-1.5 text-xs sm:text-sm focus:border-blue-500 focus:outline-none transition-colors ${
              filters.region
                ? 'border-blue-300 bg-blue-50/60 font-medium text-blue-900'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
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
            className={`rounded-lg border px-3 py-1.5 text-xs sm:text-sm focus:border-blue-500 focus:outline-none transition-colors ${
              filters.channel
                ? 'border-blue-300 bg-blue-50/60 font-medium text-blue-900'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <option value="">All Channels ({filtersMeta.channels.length})</option>
            {filtersMeta.channels.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Customer"
            value={filters.customer}
            onChange={(e) => setFilters((f) => ({ ...f, customer: e.target.value }))}
            className={`rounded-lg border px-3 py-1.5 text-xs sm:text-sm max-w-[200px] focus:border-blue-500 focus:outline-none transition-colors ${
              filters.customer
                ? 'border-blue-300 bg-blue-50/60 font-medium text-blue-900'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <option value="">All Customers ({(filtersMeta.customers || []).length})</option>
            {(filtersMeta.customers || []).map((cust) => (
              <option key={cust} value={cust}>
                {cust}
              </option>
            ))}
          </select>

          {filters.sku && onInspectSku && (
            <button
              type="button"
              onClick={() => onInspectSku(filters.sku, filters.region || '')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors cursor-pointer shadow-2xs"
            >
              <Eye className="h-3.5 w-3.5" />
              Inspect {filters.sku}
            </button>
          )}

          {activePills.length > 0 && (
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset All
            </button>
          )}
        </div>

        {activePills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] font-medium text-slate-400 mr-1">Active Filters:</span>
            {activePills.map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={pill.clear}
                title={`Clear ${pill.label} filter`}
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-800 hover:bg-blue-100 transition-colors cursor-pointer"
              >
                <span className="text-blue-500">{pill.label}:</span>
                <span className="font-semibold">{pill.value}</span>
                <X className="h-3 w-3 text-blue-500" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
