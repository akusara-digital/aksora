export default function ModuleLoading() {
  return (
    <div className="overflow-hidden border border-gray-200 bg-white animate-pulse" role="status" aria-label="Loading workspace">
      <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
        <div className="space-y-2">
          <div className="h-5 w-32 rounded bg-gray-200/80" />
          <div className="h-3.5 w-64 rounded bg-gray-100" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 w-44 rounded bg-gray-100" />
          <div className="h-8 w-24 rounded bg-gray-200/80" />
        </div>
      </div>
      <div className="flex items-center justify-between border-b border-gray-200 px-5 py-2.5">
        <div className="h-7 w-32 rounded bg-gray-100" />
        <div className="flex items-center gap-2">
          <div className="h-7 w-20 rounded bg-gray-100" />
          <div className="h-7 w-20 rounded bg-gray-100" />
        </div>
      </div>
      <div className="divide-y divide-gray-100 px-5 py-2">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-4 py-3.5">
            <div className="h-4 w-4 rounded bg-gray-100" />
            <div className="h-4 w-8 rounded bg-gray-100" />
            <div className="h-4 w-24 rounded bg-gray-100" />
            <div className="h-4 flex-1 rounded bg-gray-100" />
            <div className="h-4 w-16 rounded bg-gray-100" />
            <div className="h-4 w-24 rounded bg-gray-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

