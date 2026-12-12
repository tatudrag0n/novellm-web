import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getPublicUnitDoc,
  getPublicWork,
  getPublicWorkLayout,
  listPublicUnits,
} from "@/lib/works/publishing";
import { ReaderBody } from "@/components/read/ReaderBody";
import { Comments } from "@/components/read/Comments";
import { SaveReadPosition } from "@/components/read/ReadProgress";
import { SocialBar } from "@/components/read/SocialBar";
import { getCurrentUserId } from "@/lib/auth";
import { recordView } from "@/lib/social/store";

export const dynamic = "force-dynamic";

export default async function PublicReaderPage({
  params,
}: {
  params: Promise<{ slug: string; unitId: string }>;
}) {
  const { slug, unitId } = await params;
  const work = await getPublicWork(slug);
  if (!work) notFound();
  const [doc, units, layout] = await Promise.all([
    getPublicUnitDoc(work.id, unitId),
    listPublicUnits(work.id),
    getPublicWorkLayout(work.id),
  ]);
  if (!doc) notFound();
  const unit = units.find((u) => u.id === unitId);
  if (!unit) notFound();
  await recordView(work.id, unitId);
  const viewerId = await getCurrentUserId();

  const leafUnits = units.filter((u) => u.kind === "episode" || u.kind === "scene");
  const index = leafUnits.findIndex((u) => u.id === unitId);
  const prev = index > 0 ? leafUnits[index - 1] : null;
  const next = index >= 0 && index < leafUnits.length - 1 ? leafUnits[index + 1] : null;

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 py-8">
      <header className="flex items-center justify-between text-sm">
        <Link
          href={`/read/${work.slug}`}
          className="text-neutral-400 transition-colors hover:text-emerald-300"
        >
          ← {work.title} の目次
        </Link>
        <Link href="/explore" className="text-neutral-500 transition-colors hover:text-neutral-300">
          公開作品一覧
        </Link>
      </header>

      <h1 className="mt-6 text-xl font-bold leading-snug text-neutral-50 sm:text-2xl">{unit.title || "(無題)"}</h1>
      <p className="mt-1 text-xs text-neutral-500">
        {work.title} ・ {doc.charCount.toLocaleString()} 字
      </p>

      <ReaderBody docJson={doc.docJson} authorLayout={layout} />

      <nav className="mt-6 flex items-center justify-between gap-3 text-sm">
        {prev ? (
          <Link
            href={`/read/${work.slug}/${prev.id}`}
            className="border border-neutral-700 px-4 py-2.5 text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
          >
            ← 前の話
          </Link>
        ) : (
          <span />
        )}
        <Link href={`/read/${work.slug}`} className="text-neutral-500 hover:text-neutral-300">
          目次
        </Link>
        {next ? (
          <Link
            href={`/read/${work.slug}/${next.id}`}
            className="border border-neutral-700 px-4 py-2.5 text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
          >
            次の話 →
          </Link>
        ) : (
          <span />
        )}
      </nav>

      <SaveReadPosition workId={work.id} unitId={unitId} />
      <SocialBar slug={work.slug} workId={work.id} authorId={work.authorId} unitId={unitId} />
      <Comments
        slug={work.slug}
        workId={work.id}
        unitId={unitId}
        canModerate={viewerId === work.authorId}
      />
    </main>
  );
}
