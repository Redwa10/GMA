export default function PublicGymLandingLoading() {
  return (
    <div className="min-h-screen bg-[#f4f8f7] animate-pulse">
      <div className="h-16 bg-white border-b border-[#e3eae7] px-4 flex items-center justify-between max-w-4xl mx-auto">
        <div className="h-7 w-40 rounded-xl bg-[#dce6e3]" />
        <div className="h-9 w-28 rounded-xl bg-[#dce6e3]" />
      </div>
      <div className="max-w-4xl mx-auto px-4 py-8 flex flex-col gap-6">
        <div className="h-64 rounded-3xl bg-[#dce6e3]" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="h-40 rounded-2xl bg-white border border-[#e3eae7]" />
          <div className="h-40 rounded-2xl bg-white border border-[#e3eae7]" />
          <div className="h-40 rounded-2xl bg-white border border-[#e3eae7]" />
        </div>
      </div>
    </div>
  );
}
