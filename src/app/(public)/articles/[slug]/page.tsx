import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import {
  getArticleEngagementData,
  getPublishedArticleBySlug,
  getRelatedPublishedArticles,
} from "@/lib/data/articles";
import { ArticleReaderView } from "@/components/articles/article-reader-view";
import { ArticleViewTracker } from "@/components/articles/article-view-tracker";
import { ArticleEngagementPanel } from "@/components/articles/article-engagement-panel";
import { ArticleCard } from "@/components/articles/article-card";
import {
  buildAbsoluteUrl,
  getSiteUrl,
  normalizePageTitle,
  serializeJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return { title: "Article Not Found" };
  }

  const title = normalizePageTitle(article.seo_title || article.title);
  const description = (article.seo_description || article.summary || article.subtitle).slice(0, 165);

  const ogImage = article.og_image_url || article.cover_image_url;
  return {
    title,
    description,
    alternates: { canonical: `/articles/${article.slug}` },
    robots: { index: true, follow: true },
    openGraph: {
      title: `${title} | BizNexpedia`,
      description,
      type: "article",
      locale: "en_IN",
      siteName: "BizNexpedia",
      url: `/articles/${article.slug}`,
      publishedTime: article.published_at ?? undefined,
      modifiedTime: article.updated_at,
      images: ogImage
        ? [{ url: ogImage }]
        : [{ url: "/opengraph-image", width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | BizNexpedia`,
      description,
      images: ogImage ? [ogImage] : ["/opengraph-image"],
    },
  };
}

export default async function PublicArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    notFound();
  }

  const ctx = await getCurrentUserContext();
  let isOwnArticle = false;
  let reviewsAllowed = true;
  let authorAccountType: "individual" | "business" = "individual";
  let authorIsPremiumActive = false;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const admin = createAdminClient();
      const [{ data: ownerRow }, viewerEnt] = await Promise.all([
        admin
          .from("articles")
          .select("author_id")
          .eq("id", article.id)
          .maybeSingle(),
        ctx?.userId
          ? getUserAccountEntitlement(ctx.userId, {
              client: admin,
              isEditorialStaff: ctx.isEditorialStaff,
              isAdmin: ctx.isAdmin,
            })
          : Promise.resolve(null),
      ]);
      if (ownerRow?.author_id) {
        isOwnArticle = Boolean(ctx?.userId && ownerRow.author_id === ctx.userId);
        const authorEnt = await getUserAccountEntitlement(ownerRow.author_id, {
          client: admin,
        });
        authorAccountType = authorEnt.accountType;
        authorIsPremiumActive = authorEnt.isPremiumActive;
        reviewsAllowed =
          authorEnt.canReceivePublicReviews ||
          Boolean(viewerEnt?.isPremiumActive) ||
          Boolean(viewerEnt?.isEditorialStaff);
      } else if (viewerEnt) {
        reviewsAllowed = viewerEnt.isPremiumActive || viewerEnt.isEditorialStaff;
      }
    } catch {
      isOwnArticle = false;
    }
  }

  const [related, engagement] = await Promise.all([
    getRelatedPublishedArticles(article.id, article.category?.slug),
    getArticleEngagementData(article.id, ctx?.userId),
  ]);

  const baseUrl = getSiteUrl();
  const articleUrl = buildAbsoluteUrl(`/articles/${article.slug}`);
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${baseUrl}/` },
      { "@type": "ListItem", position: 2, name: "Articles", item: `${baseUrl}/articles` },
      ...(article.category
        ? [
            {
              "@type": "ListItem",
              position: 3,
              name: article.category.name,
              item: `${baseUrl}/articles/category/${article.category.slug}`,
            },
          ]
        : []),
      {
        "@type": "ListItem",
        position: article.category ? 4 : 3,
        name: article.title,
        item: articleUrl,
      },
    ],
  };

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${articleUrl}#article`,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": articleUrl,
    },
    headline: article.title,
    description: article.summary || article.subtitle,
    ...(article.category?.name ? { articleSection: article.category.name } : {}),
    image: article.cover_image_url ? [article.cover_image_url] : [`${baseUrl}/opengraph-image`],
    datePublished: article.published_at || article.updated_at,
    dateModified: article.updated_at,
    author: {
      "@type": "Person",
      name: article.author?.display_name || "BizNexpedia Editorial",
    },
    publisher: {
      "@type": "Organization",
      "@id": `${baseUrl}/#organization`,
      name: "BizNexpedia",
      url: baseUrl,
      logo: {
        "@type": "ImageObject",
        url: `${baseUrl}/icon`,
      },
    },
    inLanguage: "en-IN",
  };

  return (
    <div className="bg-white pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(jsonLd),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(breadcrumbJsonLd),
        }}
      />
      <ArticleViewTracker slug={article.slug} />

      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="mx-auto max-w-4xl">
          <Link
            href="/articles"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-royal-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Articles Hub
          </Link>
        </div>
      </div>

      <ArticleReaderView
        article={article}
        authorAccountType={authorAccountType}
        authorIsPremiumActive={authorIsPremiumActive}
      />

      <div className="mx-auto max-w-4xl space-y-12 px-4 sm:px-6 lg:px-8">
        <Suspense fallback={<div className="py-6 text-sm text-slate-500">Loading discussion...</div>}>
          <ArticleEngagementPanel
            slug={article.slug}
            isAuthenticated={Boolean(ctx)}
            isOwnArticle={isOwnArticle}
            reviewsAllowed={reviewsAllowed}
            currentUserId={ctx?.userId}
            isAdmin={Boolean(ctx?.isAdmin)}
            initialRatingAvg={article.rating_average}
            initialRatingCount={article.rating_count}
            initialMyRating={engagement.myRating}
            initialReviews={engagement.reviews}
            initialComments={engagement.comments}
          />
        </Suspense>

        {related.length > 0 && (
          <section className="border-t border-slate-200 pt-10">
            <h2 className="mb-5 font-serif text-2xl font-bold text-navy-900">
              Related Reading
            </h2>
            <div className="grid gap-6 sm:grid-cols-3">
              {related.map((rel) => (
                <ArticleCard key={rel.id} article={rel} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
