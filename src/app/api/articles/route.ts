import { NextResponse } from "next/server";
import { searchPublishedArticles } from "@/lib/data/articles";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? undefined;
  const categorySlug = searchParams.get("category") ?? undefined;
  const tagSlug = searchParams.get("tag") ?? undefined;
  const sortParam = searchParams.get("sort");
  const sort =
    sortParam === "popular" || sortParam === "top_rated" || sortParam === "featured_first"
      ? sortParam
      : "recent";
  const page = Number(searchParams.get("page") ?? "1") || 1;
  const pageSize = Number(searchParams.get("pageSize") ?? "9") || 9;

  const result = await searchPublishedArticles({
    q,
    categorySlug,
    tagSlug,
    sort,
    page,
    pageSize,
  });

  return NextResponse.json(result);
}
