export default function CategoryLoading() {
  return (
    <div className="min-h-screen bg-slate-50/90">
      <div className="h-52 w-full bg-navy-900/95" />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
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
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
