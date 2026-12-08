// Same layout as the deals section, so nothing jumps when it loads.
const DealsOfDaySkeleton = () => (
  <div className="container mx-auto py-8" role="status">
    <span className="sr-only">Loading deals…</span>
    <div className="mb-5 h-7 w-44 rounded bg-gray-100 animate-pulse" />
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="h-80 rounded-xl border border-gray-200 bg-gray-100 animate-pulse lg:col-span-2" />
      <div className="flex flex-col gap-4">
        <div className="h-32 flex-1 rounded-xl border border-gray-200 bg-gray-100 animate-pulse" />
        <div className="h-32 flex-1 rounded-xl border border-gray-200 bg-gray-100 animate-pulse" />
      </div>
    </div>
  </div>
);

export default DealsOfDaySkeleton;
