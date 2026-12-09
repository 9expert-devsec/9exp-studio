// Loading state of a shell report (round 78): the same blocks at about the same
// heights (header, period bar, 4 KPIs, two chart cards, a table card).

const Block = ({ className }) => <span aria-hidden="true" className={`block animate-pulse rounded-[20px] bg-track ${className}`} />;

export default function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-5" role="status" aria-label="กำลังโหลดรายงาน">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Block className="h-4 w-40 rounded-full" />
          <Block className="h-8 w-64 rounded-[10px]" />
          <Block className="h-4 w-80 rounded-full" />
        </div>
        <Block className="h-11 w-56 rounded-[14px]" />
      </div>
      <Block className="h-11 w-full max-w-2xl rounded-[14px]" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Block key={i} className="h-[132px]" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Block className="h-[340px]" />
        <Block className="h-[340px]" />
      </div>
      <Block className="h-[360px]" />
    </div>
  );
}
