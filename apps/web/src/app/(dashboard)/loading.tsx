export default function DashboardLoading() {
  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto w-full flex flex-col gap-6 animate-pulse">
      <div className="h-8 w-56 rounded-xl bg-surface-container-high" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-28 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 p-5 flex flex-col justify-between"
          >
            <div className="h-3 w-24 rounded bg-surface-container-high" />
            <div className="h-8 w-20 rounded-lg bg-surface-container-high" />
          </div>
        ))}
      </div>
      <div className="h-72 rounded-2xl bg-surface-container-lowest border border-outline-variant/30" />
    </div>
  );
}
