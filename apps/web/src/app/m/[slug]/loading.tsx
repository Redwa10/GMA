export default function MemberGymLoading() {
  return (
    <main className="min-h-screen bg-[#f4f8f7] px-4 pt-5 pb-24">
      <div className="max-w-md mx-auto flex flex-col gap-4 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#dce6e3]" />
            <div className="flex flex-col gap-1.5">
              <div className="h-4 w-32 rounded bg-[#dce6e3]" />
              <div className="h-3 w-20 rounded bg-[#e5eeeb]" />
            </div>
          </div>
          <div className="h-8 w-16 rounded-xl bg-[#dce6e3]" />
        </div>
        <div className="h-56 rounded-3xl bg-white border border-[#e3eae7] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-16 h-16 rounded-2xl bg-[#dce6e3]" />
            <div className="flex flex-col gap-2 flex-1">
              <div className="h-5 w-36 rounded bg-[#dce6e3]" />
              <div className="h-3.5 w-24 rounded bg-[#e5eeeb]" />
            </div>
          </div>
          <div className="h-12 w-full rounded-2xl bg-[#dce6e3]" />
        </div>
        <div className="h-24 rounded-2xl bg-white border border-[#e3eae7]" />
        <div className="h-28 rounded-2xl bg-white border border-[#e3eae7]" />
      </div>
    </main>
  );
}
