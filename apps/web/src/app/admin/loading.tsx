export default function AdminLoading() {
  return (
    <div className="min-h-screen bg-surface text-on-surface animate-pulse">
      <div className="h-16 bg-surface-container-lowest border-b border-outline-variant/40 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        <div className="h-6 w-52 rounded-lg bg-surface-container-high" />
        <div className="h-8 w-24 rounded-lg bg-surface-container-high" />
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-6">
        <div className="h-72 rounded-2xl bg-surface-container-lowest border border-outline-variant/30" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-64 rounded-2xl bg-surface-container-lowest border border-outline-variant/30" />
          <div className="lg:col-span-4 h-64 rounded-2xl bg-surface-container-lowest border border-outline-variant/30" />
        </div>
      </div>
    </div>
  );
}
