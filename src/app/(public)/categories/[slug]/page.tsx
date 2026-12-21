import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, PlusCircle } from "lucide-react";
import { getCategoryMetaBySlug } from "@/lib/data/categories";
import { searchPublishedProfiles } from "@/lib/data/public-profiles";
import { PublicProfileCard } from "@/components/public/profile-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatInrFromPaise } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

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

  return (
    <div className="bg-slate-50 py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Link
          href="/explore"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-navy-800"
        >
          <ArrowLeft className="h-4 w-4" /> All Categories
        </Link>

        <div className="mt-4 flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Badge variant="royal">{category.id_prefix} Registry</Badge>
              <Badge variant={category.is_paid_required ? "gold" : "success"}>
                {category.is_paid_required
                  ? `Annual Listing · ${formatInrFromPaise(category.default_plan_amount_paise)}`
                  : "Free / Exempt Category"}
              </Badge>
            </div>
            <h1 className="font-serif text-3xl font-bold text-navy-900">
              {category.name}
            </h1>
            <p className="max-w-2xl text-sm text-slate-600">{category.description}</p>
          </div>
          <Button asChild variant="royal" className="shrink-0">
            <Link href={`/dashboard/profiles/new?category=${slug}`} prefetch={false}>
              <PlusCircle className="h-4 w-4" />
              Add {category.singular_name} Profile
            </Link>
          </Button>
        </div>

        <div className="mt-8">
          {results.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <h2 className="font-serif text-xl font-semibold text-navy-900">
                No published {category.name.toLowerCase()} yet
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Be the first contributor to submit an editorially reviewed{" "}
                {category.singular_name.toLowerCase()} profile.
              </p>
              <Button asChild variant="outline" className="mt-5">
                <Link href="/auth/register">Register as Contributor</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {results.items.map((profile) => (
                  <PublicProfileCard key={profile.id} profile={profile} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  {page > 1 && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/categories/${slug}?page=${page - 1}`}>Previous</Link>
                    </Button>
                  )}
                  <span className="text-sm text-slate-600">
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
    </div>
  );
}
