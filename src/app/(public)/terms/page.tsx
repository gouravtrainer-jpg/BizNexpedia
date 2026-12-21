export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
      <h1 className="font-serif text-3xl font-bold text-navy-900">Terms of Service</h1>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-slate-600">
        <p>
          Contributors submitting profiles to BizNexpedia represent that submitted
          information is accurate, non-misleading, and compliant with applicable Indian
          laws. BizNexpedia reserves the right to request corrections, reject inaccurate
          submissions, or suspend profiles violating editorial guidelines.
        </p>
        <p>
          Paid category listings are billed in INR via Razorpay and remain subject to
          editorial approval prior to publication. Verification badges are awarded solely
          after independent document review.
        </p>
      </div>
    </div>
  );
}
