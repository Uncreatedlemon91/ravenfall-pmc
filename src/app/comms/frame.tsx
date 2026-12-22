/** Placeholders for The Net while the channel list or a channel loads. */
export function ListSkeleton() {
  return (
    <div className="hidden w-72 shrink-0 space-y-3 py-6 pr-4 lg:block">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-10 rounded-sm bg-surface animate-scan" />
      ))}
    </div>
  );
}

export function PaneSkeleton() {
  return (
    <div className="flex-1 space-y-4 px-5 py-6">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="h-14 rounded-sm bg-surface animate-scan" />
      ))}
    </div>
  );
}
