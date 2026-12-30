import type React from 'react';

export const WorkspaceSkeleton: React.FC<{ label?: string }> = ({
  label = '暗号化金庫ヘッダーを確認中...',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex"
    >
      {/* Desktop Sidebar Skeleton */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-slate-800 motion-safe:animate-pulse" />
          <div className="space-y-1.5 flex-1">
            <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800 motion-safe:animate-pulse" />
            <div className="h-2.5 w-32 rounded bg-slate-100 dark:bg-slate-800/70 motion-safe:animate-pulse" />
          </div>
        </div>
        <div className="h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/70 motion-safe:animate-pulse" />
        <div className="space-y-2 pt-2">
          {['nav-1', 'nav-2', 'nav-3', 'nav-4', 'nav-5', 'nav-6'].map((id) => (
            <div
              key={id}
              className="h-11 w-full rounded-lg bg-slate-100 dark:bg-slate-800/60 motion-safe:animate-pulse"
            />
          ))}
        </div>
      </aside>

      {/* Main Content Skeleton */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800 motion-safe:animate-pulse" />
          <div className="flex items-center gap-2">
            <div className="h-9 w-24 rounded-lg bg-slate-100 dark:bg-slate-800 motion-safe:animate-pulse" />
            <div className="h-9 w-24 rounded-lg bg-slate-100 dark:bg-slate-800 motion-safe:animate-pulse" />
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {['card-1', 'card-2', 'card-3'].map((id) => (
              <div
                key={id}
                className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
              >
                <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800 motion-safe:animate-pulse" />
                <div className="h-6 w-36 rounded bg-slate-100 dark:bg-slate-800/70 motion-safe:animate-pulse" />
                <div className="h-2.5 w-2/3 rounded bg-slate-100 dark:bg-slate-800/50 motion-safe:animate-pulse" />
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="h-4 w-52 rounded bg-slate-200 dark:bg-slate-800 motion-safe:animate-pulse" />
            {['row-1', 'row-2', 'row-3', 'row-4'].map((id) => (
              <div
                key={id}
                className="h-12 w-full rounded-lg bg-slate-100 dark:bg-slate-800/60 motion-safe:animate-pulse"
              />
            ))}
          </div>
        </main>
      </div>
    </div>
  );
};
