import Link from "next/link";
import { AlertTriangle, FileCheck2, Globe, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buildPublicMetadata } from "@/lib/seo";

export const metadata = buildPublicMetadata({
  title: "Disclaimer",
  description:
    "Platform Disclaimer for BizNexpedia regarding user-submitted content, editorial independence, verification badges, external links, and statutory rights.",
  path: "/disclaimer",
});

export default function DisclaimerPage() {
  return (
    <div className="bg-slate-50">
      <section className="bg-navy-900 py-14 text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            Platform Disclosures
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            Disclaimer
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            Important information regarding user-submitted directory profiles, articles, verification checks, external website links, and commercial reliance on BizNexpedia.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              1. Knowledge Discovery &amp; Professional Identity Platform
            </h2>
            <p>
              BizNexpedia is an informational knowledge discovery and professional identity platform featuring user-submitted profiles (Individuals, Businesses, Brands, Organisations, Institutions, and Doctors) and contributor articles. Profiles and articles are provided strictly for general public informational discovery and do not constitute legal, medical, financial, tax, or professional advice.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              2. Contributor Responsibility &amp; Editorial Independence
            </h2>
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
                <p>
                  Contributors and profile owners remain responsible for the accuracy, truthfulness, legality, and currency of all information, descriptions, credentials, claims, and media they submit to BizNexpedia.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <p>
                  BizNexpedia reserves the right to review, moderate, request factual corrections, decline, unpublish, or suspend profiles and articles at any time. Editorial decisions and content moderation remain strictly independent of subscription payments.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              3. No Endorsement or Guarantee of Commercial Results
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>No Endorsement:</strong> Public listing on BizNexpedia does not constitute an endorsement, certification, or guarantee by BizNexpedia of any listed individual, medical professional, business, brand, organisation, institution, or their credentials, qualifications, products, or services.
              </li>
              <li>
                <strong>Evidence-Based Verification Badges:</strong> Verification badges indicate only that supporting materials submitted at the time of review satisfied BizNexpedia&apos;s administrative review criteria; they are not permanent regulatory or government certifications.
              </li>
              <li>
                <strong>No Business Guarantees:</strong> Upgrading to a Free or Premium plan does not guarantee search rankings, audience reach, business leads, employment opportunities, revenue, or commercial outcomes.
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              4. External Links &amp; Independent Due Diligence
            </h2>
            <div className="flex items-start gap-2.5">
              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
              <p>
                Approved profiles and articles may include links to external websites, social channels, publications, or online marketplaces submitted by users or authors. BizNexpedia does not control and is not responsible for third-party content, availability, or practices. Visitors and businesses should conduct independent verification and due diligence before entering commercial engagements, medical consultations, or contractual relationships.
              </p>
            </div>
            <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>
                To report an inaccurate public entry or misleading representation, please use our{" "}
                <Link href="/contact" className="font-semibold text-royal-600 hover:underline">
                  Contact Us
                </Link>{" "}
                page or email{" "}
                <a href="mailto:hello@biznexpedia.com" className="font-semibold text-royal-600 hover:underline">
                  hello@biznexpedia.com
                </a>
                . Nothing in this Disclaimer restricts legal rights or remedies that cannot lawfully be excluded under applicable Indian law.
              </p>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
