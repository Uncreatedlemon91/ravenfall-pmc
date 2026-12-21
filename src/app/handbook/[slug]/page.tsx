import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { markArticleRead } from "@/app/me/actions";
import { ActionForm } from "@/components/action-form";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { LocalTime } from "@/components/local-time";
import { Markdown } from "@/components/markdown";
import { QuizForm } from "@/components/quiz-form";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { getArticle } from "@/lib/handbook";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Handbook" };

export default function ArticlePage({ params }: PageProps<"/handbook/[slug]">) {
  return (
    <Suspense fallback={<BannerSkeleton />}>
      <RequireTier min="member" next="/handbook">
        {(viewer) => <ArticleView params={params} viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

async function ArticleView({ params, viewer }: { params: PageProps<"/handbook/[slug]">["params"]; viewer: CurrentProfile }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) notFound();
  const a = await getArticle(slug, viewer.id);
  if (!a) notFound();
  return (
    <article>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.handbook)}
        eyebrow={<>Handbook · {a.category}</>}
        title={a.title}
        back={{ href: "/handbook", label: "Handbook" }}
        wide={false}
      >
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <span>Updated <LocalTime iso={a.updated_at} withZone={false} /></span>
          {a.required ? <span className="text-accent">Required reading</span> : null}
          {hasTier(viewer, "admin") ? (
            <Link href={`/admin/handbook/${a.id}`} className="hover:text-text">Edit</Link>
          ) : null}
        </p>
      </PageBanner>
      <div className="mx-auto max-w-3xl space-y-10 px-5 py-12">

        <Markdown source={a.body} />

        {a.questions > 0 ? (
          <section className="card p-6" aria-labelledby="quiz">
            <p className="eyebrow">Check your understanding</p>
            <h2 id="quiz" className="display mt-2 text-2xl">Quiz</h2>
            <p className="mt-2 text-sm text-muted">
              {a.passed ? "You've passed this one. " : ""}
              {a.qualification ? `Pass to be proposed for ${a.qualification.code} (${a.qualification.name}). ` : ""}
              Every answer must be right. Three tries per ten minutes.
            </p>
            <div className="mt-6">
              <QuizForm articleId={a.id} questions={a.quiz} passedBefore={a.passed} qualification={a.qualification?.code ?? null} />
            </div>
          </section>
        ) : a.read ? (
          <p className="text-sm text-ok">✓ Read</p>
        ) : (
          <ActionForm action={markArticleRead} submitLabel="Mark as read" buttonClassName="btn-primary px-5 py-2.5" toast>
            <input type="hidden" name="article_id" value={a.id} />
          </ActionForm>
        )}
      </div>
    </article>
  );
}
