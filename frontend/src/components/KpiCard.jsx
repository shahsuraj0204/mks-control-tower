export function KpiCard({
  label,
  value,
  subtext,
  tone = 'default',
  badge,
  active = false,
  onClick,
  icon: Icon,
}) {
  const toneClasses = {
    default: 'border-slate-200/90 bg-white',
    blue: 'border-blue-200/90 bg-gradient-to-br from-white to-blue-50/60',
    emerald: 'border-emerald-200/90 bg-gradient-to-br from-white to-emerald-50/60',
    amber: 'border-amber-200/90 bg-gradient-to-br from-white to-amber-50/60',
    rose: 'border-rose-200/90 bg-gradient-to-br from-white to-rose-50/60',
    slate: 'border-slate-800 bg-slate-900 text-white',
  };

  const accentBar = {
    default: 'bg-slate-300',
    blue: 'bg-blue-600',
    emerald: 'bg-emerald-600',
    amber: 'bg-amber-500',
    rose: 'bg-rose-600',
    slate: 'bg-blue-500',
  };

  const isDark = tone === 'slate';
  const InteractiveTag = onClick ? 'button' : 'div';

  return (
    <InteractiveTag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`group relative overflow-hidden rounded-xl border p-4 text-left shadow-xs transition-all ${
        toneClasses[tone] || toneClasses.default
      } ${
        active
          ? 'ring-2 ring-blue-600 border-blue-500 shadow-sm'
          : onClick
          ? 'cursor-pointer hover:border-slate-300 hover:shadow-sm'
          : ''
      }`}
    >
      <span
        className={`absolute inset-x-0 top-0 h-0.5 ${
          active ? 'bg-blue-600' : accentBar[tone] || accentBar.default
        }`}
      />
      <div className="flex items-start justify-between gap-2">
        <p
          className={`text-[11px] font-semibold uppercase tracking-wider ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {label}
        </p>
        {badge ? (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              isDark ? 'bg-slate-800 text-blue-300' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {badge}
          </span>
        ) : Icon ? (
          <Icon className={`h-4 w-4 ${isDark ? 'text-slate-400' : 'text-slate-400'}`} />
        ) : null}
      </div>
      <p
        className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${
          isDark ? 'text-white' : 'text-slate-900'
        }`}
      >
        {value}
      </p>
      {subtext && (
        <p className={`mt-1 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{subtext}</p>
      )}
    </InteractiveTag>
  );
}
