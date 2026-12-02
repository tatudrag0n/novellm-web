/**
 * 作品の表紙。表紙画像がある場合は公開配信用 URL を表示し、
 * ない場合はタイトルと作者名のタイポグラフィ表紙にフォールバックする。
 */
export function WorkCover({
  title,
  author,
  coverImageId,
  className = "w-full",
}: {
  title: string;
  author: string;
  coverImageId: string | null;
  className?: string;
}) {
  if (coverImageId) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/public-images/${coverImageId}`}
        alt={`${title} の表紙`}
        className={`aspect-[3/4] border border-neutral-800 object-cover ${className}`}
        loading="lazy"
      />
    );
  }
  return (
    <div
      className={`flex aspect-[3/4] flex-col border border-emerald-900 bg-emerald-950 px-3 py-3 ${className}`}
      aria-label={`${title} の表紙`}
      role="img"
    >
      <p className="text-[9px] tracking-[0.25em] text-emerald-500">NOVELLM</p>
      <p className="mt-3 line-clamp-6 font-serif text-sm font-semibold leading-relaxed text-emerald-50">
        {title}
      </p>
      <p className="mt-auto truncate text-[10px] text-emerald-300/80">{author}</p>
    </div>
  );
}
