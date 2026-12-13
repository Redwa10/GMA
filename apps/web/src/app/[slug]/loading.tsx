export default function PublicGymLandingLoading() {
  return (
    <div className="min-h-screen bg-[#090B0E] animate-pulse">
      <div className="h-16 bg-[#090B0E] border-b border-white/10 px-4 sm:px-6 flex items-center justify-between max-w-6xl mx-auto">
        <div className="h-7 w-44 rounded-lg bg-white/10" />
        <div className="h-9 w-28 rounded-lg bg-white/10" />
      </div>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 flex flex-col gap-8">
        <div className="h-72 rounded-3xl bg-[#11141A] border border-white/10" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-44 rounded-2xl bg-[#11141A] border border-white/10" />
          <div className="h-44 rounded-2xl bg-[#11141A] border border-white/10" />
          <div className="h-44 rounded-2xl bg-[#11141A] border border-white/10" />
        </div>
      </div>
    </div>
  );
}
