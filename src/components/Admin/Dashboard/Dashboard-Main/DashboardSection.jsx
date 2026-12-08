// One card-with-header section, shared by the summary cards and the chart
// below them, so the two halves of the dashboard read as one page rather
// than two components built at different times.
export default function DashboardSection({ title, icon: Icon, action, children }) {
  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
      <div className="flex items-center justify-between gap-4 border-b border-gray-100 dark:border-gray-800 px-5 py-4">
        <h2 className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
          {Icon && <Icon className="size-4 text-gray-400 dark:text-gray-500" aria-hidden="true" />}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
