"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const TOPICS = [
  { value: "general", label: "General Platform Enquiries" },
  { value: "registration", label: "Profile Registration" },
  { value: "editorial", label: "Profile Editorial Review" },
  { value: "verification", label: "Profile Verification" },
  { value: "billing", label: "Subscription & Billing (INR)" },
  { value: "razorpay", label: "Razorpay Payment Issues" },
  { value: "refund_cancellation", label: "Refund & Cancellation Requests" },
  { value: "articles", label: "Article Submission & Publishing" },
  { value: "technical", label: "Technical Support" },
  { value: "correction", label: "Report a Factual Correction" },
  { value: "partnerships", label: "Institutional & Association Partnerships" },
] as const;

export function ContactSupportForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState<(typeof TOPICS)[number]["value"]>("general");
  const [biznexId, setBiznexId] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [emailDispatched, setEmailDispatched] = useState(true);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          topic,
          biznexId,
          subject,
          message,
          website,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        emailDelivered?: boolean;
      };
      if (!res.ok) {
        setError(data.error || "Unable to send your support request right now.");
        return;
      }

      setEmailDispatched(Boolean(data.emailDelivered));
      setSubmitted(true);
      setSubject("");
      setMessage("");
      setBiznexId("");
    } catch {
      setError("Network error while sending support request.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
        <h3 className="mt-3 font-serif text-lg font-bold text-emerald-950">
          Support Request Received
        </h3>
        <p className="mt-1.5 text-sm text-emerald-800">
          Thank you, <strong>{name}</strong>. Your inquiry has been logged for our
          BizNexpedia support desk ({email}).
        </p>
        {!emailDispatched && (
          <p className="mt-2 text-xs text-amber-800">
            Note: Outbound email notifications await Resend configuration; your message was saved directly to Admin Notifications. For urgent replies, write to{" "}
            <a href="mailto:hello@biznexpedia.com" className="font-semibold underline">
              hello@biznexpedia.com
            </a>
            .
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-4 bg-white"
          onClick={() => setSubmitted(false)}
        >
          Send Another Message
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Anti-spam honeypot */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="hidden"
        aria-hidden="true"
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contact-name">Full Name *</Label>
          <Input
            id="contact-name"
            required
            placeholder="Your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contact-email">Email Address *</Label>
          <Input
            id="contact-email"
            type="email"
            required
            placeholder="you@organisation.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contact-topic">Support Topic *</Label>
          <select
            id="contact-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value as (typeof TOPICS)[number]["value"])}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-600"
          >
            {TOPICS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contact-bnp">BizNexpedia ID (Optional)</Label>
          <Input
            id="contact-bnp"
            placeholder="e.g., BNP-BIZ-00012"
            value={biznexId}
            onChange={(e) => setBiznexId(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="contact-subject">Subject *</Label>
        <Input
          id="contact-subject"
          required
          placeholder="Concise summary of your request"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="contact-message">Message *</Label>
        <Textarea
          id="contact-message"
          required
          rows={5}
          placeholder="Share relevant profile slugs, payment order IDs, or details so our editorial and support desk can assist quickly."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </div>

      <Button type="submit" variant="royal" disabled={submitting} className="w-full sm:w-auto">
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        Send Support Request
      </Button>
    </form>
  );
}
