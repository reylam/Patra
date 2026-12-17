import { cn } from '@/lib/utils';

interface SkeletonProps {
  className?: string;
  tone?: 'light' | 'dark';
}

export function Skeleton({ className, tone = 'light' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        tone === 'dark' ? 'patra-skeleton-dark' : 'patra-skeleton',
        'rounded-lg',
        className,
      )}
    />
  );
}

/** Skeleton halaman penuh untuk transisi rute lazy & pengecekan sesi */
export function FullPageSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Memuat halaman PATRA"
      className="min-h-screen bg-[#FAFBFD]"
    >
      {/* Topbar skeleton */}
      <div className="border-b border-slate-200/70 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-5 w-20 rounded-md" />
          </div>
          <div className="hidden items-center gap-6 md:flex">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-3.5 w-16" />
          </div>
          <Skeleton className="h-9 w-28 rounded-xl sm:w-36" />
        </div>
      </div>

      {/* Konten utama */}
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-6 lg:px-10">
        <div className="space-y-2.5">
          <Skeleton className="h-7 w-56 rounded-lg sm:w-72" />
          <Skeleton className="h-4 w-40 rounded-md sm:w-52" />
        </div>

        {/* 4 kartu KPI */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm sm:p-5"
            >
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="mt-2 h-3 w-4/5 opacity-75" />
              <Skeleton className="mt-5 h-8 w-20 rounded-lg" />
            </div>
          ))}
        </div>

        {/* Panel konten utama */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm lg:col-span-2">
            <Skeleton className="h-5 w-44" />
            <div className="mt-4 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-4 py-1.5">
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/5" />
                    <Skeleton className="h-3 w-2/5 opacity-75" />
                  </div>
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="mt-4 h-56 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
