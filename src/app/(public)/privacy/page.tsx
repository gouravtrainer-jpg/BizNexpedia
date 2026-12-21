export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
      <h1 className="font-serif text-3xl font-bold text-navy-900">Privacy Policy</h1>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-slate-600">
        <p>
          BizNexpedia collects contributor account information and profile submission
          details strictly to operate the knowledge discovery platform, process editorial
          reviews, manage applicable INR subscriptions via Razorpay, and conduct optional
          identity verification.
        </p>
        <p>
          Private verification documents are stored in restricted non-public storage and
          accessed exclusively by authorized administrators during verification reviews.
          Public profile pages only display fields designated for public discovery.
        </p>
      </div>
    </div>
  );
}
