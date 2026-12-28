export default function ExploreLoading() {
  return (
    <div className="min-h-screen bg-slate-50/90">
      <div className="h-56 w-full bg-navy-900/95 sm:h-64" />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap gap-2.5">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-9 w-28 rounded-full bg-slate-200/80 motion-safe:animate-pulse"
            />
          ))}
        </div>
        <div className="mb-8 h-24 w-full rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200/80">
          <div className="h-10 w-full rounded-lg bg-slate-100 motion-safe:animate-pulse" />
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex h-[360px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
            >
              <div className="h-36 w-full bg-[#102B59]/90 motion-safe:animate-pulse" />
              <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                <div className="-mt-[52px] mb-4 h-[104px] w-[104px] rounded-[14px] border-[3px] border-[#D4AF37]/70 bg-slate-200 motion-safe:animate-pulse" />
                <div className="h-5 w-3/4 rounded bg-slate-200 motion-safe:animate-pulse" />
                <div className="mt-2 h-3.5 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
                <div className="mt-4 space-y-2">
                  <div className="h-3 w-full rounded bg-slate-100 motion-safe:animate-pulse" />
                  <div className="h-3 w-5/6 rounded bg-slate-100 motion-safe:animate-pulse" />
                </div>
                <div className="mt-8 grid grid-cols-2 gap-2.5">
                  <div className="h-10 rounded-xl bg-slate-200/80 motion-safe:animate-pulse" />
                  <div className="h-10 rounded-xl bg-slate-100 motion-safe:animate-pulse" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
