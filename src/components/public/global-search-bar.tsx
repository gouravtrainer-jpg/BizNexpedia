"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DEFAULT_CATEGORIES, SEARCH_SUGGESTIONS } from "@/lib/data/categories";

export function GlobalSearchBar({
  initialQuery = "",
  initialCategory = "all",
  showSuggestions = true,
}: {
  initialQuery?: string;
  initialCategory?: string;
  showSuggestions?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (category && category !== "all") params.set("category", category);
    router.push(`/explore?${params.toString()}`);
  }

  function applySuggestion(text: string) {
    const params = new URLSearchParams();
    params.set("q", text);
    if (category !== "all") params.set("category", category);
    router.push(`/explore?${params.toString()}`);
  }

  return (
    <div className="w-full max-w-3xl">
      <form
        onSubmit={handleSearch}
        className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-lg sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-2 px-2">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search individuals, businesses, brands, cities, or BizNexpedia ID..."
            aria-label="Search BizNexpedia"
            className="h-10 w-full bg-transparent text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2 border-t border-slate-100 pt-2 sm:border-l sm:border-t-0 sm:pl-2 sm:pt-0">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-navy-800 focus:outline-none focus:ring-2 focus:ring-royal-600"
          >
            <option value="all">All Categories</option>
            {DEFAULT_CATEGORIES.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>
          <Button type="submit" variant="royal" className="h-10 px-5">
            Search
          </Button>
        </div>
      </form>

      {showSuggestions && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="text-slate-300">Try:</span>
          {SEARCH_SUGGESTIONS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => applySuggestion(item)}
              className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-slate-200 transition hover:bg-white/20 hover:text-white"
            >
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
