"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SearchableComboboxProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: string[];
  placeholder?: string;
  emptyMessage?: string;
  loading?: boolean;
  unavailableMessage?: string | null;
  disabled?: boolean;
  allowManual?: boolean;
  "aria-label"?: string;
  className?: string;
}

export function SearchableCombobox({
  id,
  value,
  onChange,
  options,
  placeholder = "Select or type manually",
  emptyMessage = "No matching suggestions found.",
  loading = false,
  unavailableMessage = null,
  disabled = false,
  allowManual = true,
  "aria-label": ariaLabel,
  className,
}: SearchableComboboxProps) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setHighlightedIndex(-1);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options.slice(0, 80);

    const starts: string[] = [];
    const contains: string[] = [];
    for (const opt of options) {
      const lower = opt.toLowerCase();
      if (lower.startsWith(q)) {
        starts.push(opt);
      } else if (lower.includes(q)) {
        contains.push(opt);
      }
    }
    return [...starts, ...contains].slice(0, 80);
  }, [options, value]);

  const hasExactMatch = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return true;
    return options.some((opt) => opt.toLowerCase() === q);
  }, [options, value]);

  function selectOption(optionValue: string) {
    onChange(optionValue);
    setOpen(false);
    setHighlightedIndex(-1);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      setHighlightedIndex((prev) =>
        filteredOptions.length === 0
          ? -1
          : Math.min(prev + 1, filteredOptions.length - 1)
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter" && open) {
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        e.preventDefault();
        selectOption(filteredOptions[highlightedIndex]);
      } else {
        e.preventDefault();
        setOpen(false);
        setHighlightedIndex(-1);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
      setHighlightedIndex(-1);
    }
  }

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400"
          aria-hidden="true"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            if (!disabled) setOpen(true);
          }}
          onClick={() => {
            if (!disabled && !open) setOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (!disabled) setOpen(true);
            setHighlightedIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          className={cn(
            "flex h-10 w-full rounded-md border border-slate-300 bg-white pl-8 pr-14 text-sm text-navy-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60"
          )}
        />

        <div className="absolute right-2 flex items-center gap-0.5">
          {loading && (
            <Loader2
              className="mr-0.5 h-3.5 w-3.5 animate-spin text-royal-600"
              aria-label="Loading options"
            />
          )}
          {!disabled && value.length > 0 && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={() => {
                onChange("");
                setOpen(true);
                setHighlightedIndex(-1);
              }}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="Toggle suggestions"
            onClick={() => {
              if (!disabled) setOpen((prev) => !prev);
            }}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-150",
                open && "rotate-180"
              )}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {open && !disabled && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-40 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {loading && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-royal-600" />
              Loading location suggestions...
            </div>
          )}

          {unavailableMessage && (
            <div className="border-b border-slate-100 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-800">
              {unavailableMessage}
            </div>
          )}

          {!loading && filteredOptions.length === 0 && (
            <div className="px-3 py-2 text-xs text-slate-500">
              {emptyMessage}
            </div>
          )}

          {filteredOptions.map((opt, idx) => {
            const isSelected =
              opt.trim().toLowerCase() === value.trim().toLowerCase();
            const isHighlighted = idx === highlightedIndex;
            return (
              <button
                key={opt}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => selectOption(opt)}
                onMouseEnter={() => setHighlightedIndex(idx)}
                className={cn(
                  "flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors",
                  isHighlighted
                    ? "bg-royal-50 text-navy-900"
                    : "text-slate-700 hover:bg-slate-50",
                  isSelected && "font-medium text-royal-700"
                )}
              >
                <span className="truncate">{opt}</span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-royal-600" />
                )}
              </button>
            );
          })}

          {allowManual && value.trim().length > 0 && !hasExactMatch && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => selectOption(value.trim())}
              className="mt-1 flex w-full items-center gap-1.5 border-t border-slate-100 bg-slate-50/80 px-3 py-2 text-left text-xs font-medium text-royal-700 hover:bg-royal-50"
            >
              Use &ldquo;{value.trim()}&rdquo; (manual entry)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
