// Same shape as the category row, so nothing jumps when it loads.
const CategoryCardSkeleton = () => (
  <div className="container mx-auto pt-8" role="status">
    <span className="sr-only">Loading categories…</span>
    <div className="mb-5 h-7 w-44 rounded bg-gray-100 animate-pulse" />
    <div className="flex gap-3 overflow-hidden md:grid md:grid-cols-6 md:gap-5 lg:grid-cols-8">
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="flex w-20 shrink-0 flex-col items-center animate-pulse sm:w-24 md:w-auto">
          <div className="h-16 w-16 rounded-full bg-gray-100 sm:h-20 sm:w-20" />
          <div className="mt-2 h-3 w-14 rounded bg-gray-100" />
        </div>
      ))}
    </div>
  </div>
);

export default CategoryCardSkeleton;
