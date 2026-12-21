"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function NewsletterSignupCard() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/articles/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Unable to subscribe right now.");
        return;
      }
      setDone(true);
      setEmail("");
    } catch {
      setError("Network error subscribing to newsletter.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-navy-700 bg-navy-900 p-6 text-white sm:p-8">
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gold-300">
            <Mail className="h-4 w-4" /> Knowledge Digest
          </div>
          <h3 className="mt-1 font-serif text-2xl font-bold text-white">
            Receive curated BizNexpedia insights in your inbox
          </h3>
          <p className="mt-1 text-sm text-slate-300">
            Weekly editorial highlights on Indian business, innovation, leadership, and public policy.
          </p>
        </div>

        {done ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-4 py-3 text-sm text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            Subscription confirmed — check your inbox shortly.
          </div>
        ) : (
          <form onSubmit={handleSubscribe} className="w-full max-w-md space-y-2">
            <div className="flex gap-2">
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.in"
                className="border-navy-600 bg-navy-800 text-white placeholder:text-slate-400"
              />
              <Button type="submit" variant="gold" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Subscribe"}
              </Button>
            </div>
            {error && <p className="text-xs text-red-300">{error}</p>}
          </form>
        )}
      </div>
    </div>
  );
}
