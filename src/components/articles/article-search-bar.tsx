"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ArticleCategory } from "@/types/database";

export function ArticleSearchBar({
  categories,
  initialQuery = "",
  initialCategory = "all",
  dark = false,
}: {
  categories: ArticleCategory[];
  initialQuery?: string;
  initialCategory?: string;
  dark?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (category && category !== "all") params.set("category", category);
    router.push(`/articles/search?${params.toString()}`);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`flex w-full max-w-3xl flex-col gap-2 rounded-xl p-2 shadow-lg sm:flex-row sm:items-center ${
        dark ? "bg-white text-navy-900" : "border border-slate-200 bg-white text-navy-900"
      }`}
    >
      <div className="flex flex-1 items-center gap-2 px-3">
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search articles, case studies, authors, or topics..."
          className="h-10 w-full bg-transparent text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none"
        />
      </div>
      <select
        aria-label="Filter by article category"
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-navy-800 sm:w-48"
      >
        <option value="all">All Categories</option>
        {categories.map((cat) => (
          <option key={cat.slug} value={cat.slug}>
            {cat.name}
          </option>
        ))}
      </select>
      <Button type="submit" variant="royal" className="h-10 px-5">
        Search Articles
      </Button>
    </form>
  );
}
