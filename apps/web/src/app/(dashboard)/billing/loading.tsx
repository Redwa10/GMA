export default function BillingLoading() {
  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto w-full flex flex-col gap-6 animate-pulse">
      <div className="flex flex-col gap-2">
        <div className="h-3 w-44 rounded bg-surface-container-high" />
        <div className="h-8 w-64 rounded-xl bg-surface-container-high" />
      </div>
      <div className="h-44 rounded-2xl bg-surface-container-lowest border border-outline-variant/30" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="h-28 rounded-2xl bg-surface-container-lowest border border-outline-variant/30"
          />
        ))}
      </div>
      <div className="h-64 rounded-2xl bg-surface-container-lowest border border-outline-variant/30" />
    </div>
  );
}
