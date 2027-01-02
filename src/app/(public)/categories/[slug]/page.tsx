import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, PlusCircle, Search } from "lucide-react";
import { getCategoryMetaBySlug } from "@/lib/data/categories";
import { getCategoryVisualTheme } from "@/lib/data/category-themes";
import { searchPublishedProfiles } from "@/lib/data/public-profiles";
import { PublicProfileCard } from "@/components/public/profile-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatInrFromPaise } from "@/lib/india/constants";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  buildWebPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam || "1") || 1);
  const category = getCategoryMetaBySlug(slug);
  if (!category) {
    return {
      title: "Category Not Found",
      robots: { index: false, follow: false },
    };
  }

  const title =
    page > 1
      ? `${category.name} Directory (Page ${page})`
      : `${category.name} Directory Across India (${category.id_prefix})`;
  const description = `${category.description} Explore editorially reviewed ${category.name.toLowerCase()} profiles with BizNexpedia IDs across India.`;

  return buildPublicMetadata({
    title,
    description,
    path: `/categories/${slug}`,
    keywords: [
      `BizNexpedia ${category.name}`,
      `${category.name} India directory`,
      `${category.singular_name} profiles India`,
      category.id_prefix,
    ],
    robots: page > 1 ? { index: false, follow: true } : { index: true, follow: true },
  });
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const category = getCategoryMetaBySlug(slug);

  if (!category) {
    notFound();
  }

  const page = Number(pageParam || "1") || 1;
  const results = await searchPublishedProfiles({
    category: slug,
    page,
    pageSize: 12,
  });

  const totalPages = Math.max(1, Math.ceil(results.total / results.pageSize));
  const theme = getCategoryVisualTheme(slug);
  const CategoryIcon = theme.Icon;
  const pageJsonLd = buildWebPageJsonLd({
    title: `${category.name} Directory Across India`,
    description: category.description,
    path: `/categories/${slug}`,
    type: "CollectionPage",
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Explore", path: "/explore" },
    { name: category.name, path: `/categories/${slug}` },
  ]);

  return (
    <div className="min-h-screen bg-slate-50/90">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(pageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {/* Category Header Hero */}
      <section className={`relative overflow-hidden bg-gradient-to-br ${theme.coverGradient} py-10 text-white sm:py-12`}>
        <div className={`pointer-events-none absolute inset-0 ${theme.coverGlow}`} />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Link
            href="/explore"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 transition-colors hover:text-white sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" /> All Categories
          </Link>

          <div className="mt-5 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-white backdrop-blur">
                <CategoryIcon className="h-7 w-7" />
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="gold" className="border-gold-400/40 bg-gold-500/15 text-gold-200">
                    {category.id_prefix} Registry · {theme.identityLabel}
                  </Badge>
                  <Badge variant="outline" className="border-white/25 bg-white/10 text-white">
                    {results.total} Published
                  </Badge>
                  {category.is_paid_required && (
                    <Badge variant="outline" className="border-amber-300/40 bg-amber-500/15 text-amber-200">
                      Annual Listing · {formatInrFromPaise(category.default_plan_amount_paise)}
                    </Badge>
                  )}
                </div>
                <h1 className="font-serif text-3xl font-bold text-white sm:text-4xl">
                  {category.name}
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                  {category.description}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                asChild
                variant="outline"
                className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <Link href={`/explore?category=${slug}`}>
                  <Search className="h-4 w-4" />
                  Filter {category.name}
                </Link>
              </Button>
              <Button asChild variant="gold" className="shrink-0 shadow-sm">
                <Link href={`/dashboard/profiles/new?category=${slug}`} prefetch={false}>
                  <PlusCircle className="h-4 w-4" />
                  Add {category.singular_name} Profile
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {results.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-xs">
            <CategoryIcon className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 font-serif text-xl font-semibold text-navy-900">
              No published {category.name.toLowerCase()} yet
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Be the first contributor to submit an editorially reviewed{" "}
              {category.singular_name.toLowerCase()} profile.
            </p>
            <Button asChild variant="royal" className="mt-5">
              <Link href="/auth/register">Register as Contributor</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {results.items.map((profile) => (
                <PublicProfileCard key={profile.id} profile={profile} />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mt-10 flex items-center justify-center gap-3">
                {page > 1 && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/categories/${slug}?page=${page - 1}`}>Previous</Link>
                  </Button>
                )}
                <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/categories/${slug}?page=${page + 1}`}>Next</Link>
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
