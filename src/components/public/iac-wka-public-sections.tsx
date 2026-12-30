import {
  Award,
  BookOpen,
  Briefcase,
  Compass,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  Newspaper,
  Sparkles,
  Trophy,
} from "lucide-react";
import type { IacPublicViewData } from "@/lib/profiles/iac";
import type { WkaPublicViewData } from "@/lib/profiles/wka";
import { ProfileSectionCard } from "@/components/public/profile-section-card";
import { Badge } from "@/components/ui/badge";

interface ShowcaseCardProps {
  title: string;
  subtitle?: string;
  metaBadge?: string;
  description?: string;
  imageUrl?: string;
  link?: string;
  linkLabel?: string;
}

function EncyclopediaEntryCard({
  title,
  subtitle,
  metaBadge,
  description,
  imageUrl,
  link,
  linkLabel = "Reference Link",
}: ShowcaseCardProps) {
  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-[#F5F7FB]/65 transition-colors hover:border-[#D4AF37]/60 hover:bg-white">
      {imageUrl && (
        <div className="h-44 w-full overflow-hidden border-b border-slate-200/80 bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={title}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        </div>
      )}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="font-serif text-base font-bold leading-snug text-[#14243A]">
              {title}
            </h3>
            {metaBadge && (
              <Badge variant="gold" className="shrink-0 text-[11px]">
                {metaBadge}
              </Badge>
            )}
          </div>
          {subtitle && (
            <p className="text-xs font-semibold text-royal-700">{subtitle}</p>
          )}
          {description && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-[#667085]">
              {description}
            </p>
          )}
        </div>
        {link && (
          <div className="pt-1">
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-700 hover:underline"
            >
              {linkLabel} <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          </div>
        )}
      </div>
    </article>
  );
}

export function IacPublicSections({ data }: { data: IacPublicViewData }) {
  const linkItems = [
    { label: "Official Website", url: data.professionalLinks.website },
    { label: "Instagram", url: data.professionalLinks.instagram },
    { label: "Facebook", url: data.professionalLinks.facebook },
    { label: "LinkedIn", url: data.professionalLinks.linkedin },
    { label: "YouTube Channel", url: data.professionalLinks.youtubeChannel },
    { label: "Other Professional Link", url: data.professionalLinks.otherLink },
  ].filter((item): item is { label: string; url: string } => Boolean(item.url));

  return (
    <>
      {/* 5. About (Short Intro, Professional Biography, Area of Expertise, Known For) */}
      <ProfileSectionCard
        id="about"
        title="About"
        subtitle={
          data.professionalCategoryDisplay ||
          data.areaOfExpertise ||
          "Influencer, Artist & Celebrity"
        }
        icon={<FileText className="h-4.5 w-4.5" />}
      >
        <div className="space-y-4">
          {data.shortIntro && (
            <p className="text-[15px] font-medium leading-relaxed text-[#14243A]">
              {data.shortIntro}
            </p>
          )}
          {data.professionalBiography && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-[#667085]">
              {data.professionalBiography}
            </p>
          )}
          {(data.areaOfExpertise || data.knownFor) && (
            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              {data.areaOfExpertise && (
                <div className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                    Area of Expertise
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#14243A]">
                    {data.areaOfExpertise}
                  </p>
                </div>
              )}
              {data.knownFor && (
                <div className="rounded-xl border border-slate-200/80 bg-[#F5F7FB]/80 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                    Known For
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#14243A]">
                    {data.knownFor}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </ProfileSectionCard>

      {/* 6. Professional Journey */}
      {data.professionalJourney && (
        <ProfileSectionCard
          id="professional-journey"
          title="Professional Journey"
          subtitle="Milestones, evolution & artistic breakthroughs"
          icon={<Compass className="h-4.5 w-4.5" />}
        >
          <p className="whitespace-pre-line text-sm leading-relaxed text-[#14243A]">
            {data.professionalJourney}
          </p>
        </ProfileSectionCard>
      )}

      {/* 7. Featured Work */}
      {data.featuredWork.length > 0 && (
        <ProfileSectionCard
          id="featured-work"
          title="Featured Work"
          subtitle="Signature portfolios, projects & creative milestones"
          icon={<Briefcase className="h-4.5 w-4.5" />}
          rightSlot={
            <Badge variant="outline" className="bg-white">
              {data.featuredWork.length}{" "}
              {data.featuredWork.length === 1 ? "Work" : "Works"}
            </Badge>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {data.featuredWork.map((work, idx) => (
              <EncyclopediaEntryCard
                key={`${work.title}-${idx}`}
                title={work.title}
                description={work.description}
                imageUrl={work.imageUrl}
                link={work.link}
                linkLabel="View Reference"
              />
            ))}
          </div>
        </ProfileSectionCard>
      )}

      {/* 8. Achievements & Recognition */}
      {data.achievements.length > 0 && (
        <ProfileSectionCard
          id="achievements"
          title="Achievements & Recognition"
          subtitle="Awards, honors, titles & official recognitions"
          iconTone="gold"
          icon={<Award className="h-4.5 w-4.5" />}
          rightSlot={
            <Badge variant="outline" className="bg-white">
              {data.achievements.length}
            </Badge>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {data.achievements.map((ach, idx) => (
              <EncyclopediaEntryCard
                key={`${ach.title}-${idx}`}
                title={ach.title}
                subtitle={ach.organization}
                metaBadge={ach.year || undefined}
                description={ach.description}
                imageUrl={ach.imageUrl}
                link={ach.link}
                linkLabel="Official Reference"
              />
            ))}
          </div>
        </ProfileSectionCard>
      )}

      {/* 9. Media & Publications */}
      {data.mediaPublications.length > 0 && (
        <ProfileSectionCard
          id="media-publications"
          title="Media & Publications"
          subtitle="Editorial coverage, press features & books"
          icon={<Newspaper className="h-4.5 w-4.5" />}
          rightSlot={
            <Badge variant="outline" className="bg-white">
              {data.mediaPublications.length}
            </Badge>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {data.mediaPublications.map((pub, idx) => (
              <EncyclopediaEntryCard
                key={`${pub.title}-${idx}`}
                title={pub.title}
                subtitle={pub.publisher}
                metaBadge={pub.year || undefined}
                imageUrl={pub.imageUrl}
                link={pub.link}
                linkLabel="Read Coverage"
              />
            ))}
          </div>
        </ProfileSectionCard>
      )}

      {/* 10. Professional Links */}
      {linkItems.length > 0 && (
        <ProfileSectionCard
          id="professional-links"
          title="Professional Links"
          subtitle="Verified official profiles & channels"
          icon={<Globe className="h-4.5 w-4.5" />}
        >
          <div className="flex flex-wrap gap-2.5">
            {linkItems.map((item) => (
              <a
                key={item.label}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F5F7FB] px-3.5 py-2 text-xs font-semibold text-[#102B59] transition hover:border-[#D4AF37] hover:bg-white"
              >
                <Link2 className="h-3.5 w-3.5 text-royal-600" />
                <span>{item.label}</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </a>
            ))}
          </div>
        </ProfileSectionCard>
      )}
    </>
  );
}

export function WkaPublicSections({ data }: { data: WkaPublicViewData }) {
  return (
    <>
      {/* 5. About (Short Intro, Biography, Key Skills, Future Aspirations) */}
      <ProfileSectionCard
        id="about"
        title="About Young Achiever"
        subtitle={
          [
            data.talentCategoryDisplay,
            data.birthYear ? `Born ${data.birthYear}` : "",
          ]
            .filter(Boolean)
            .join(" · ") || "Wonder Kid & Young Achiever"
        }
        icon={<FileText className="h-4.5 w-4.5" />}
      >
        <div className="space-y-4">
          {data.shortIntro && (
            <p className="text-[15px] font-medium leading-relaxed text-[#14243A]">
              {data.shortIntro}
            </p>
          )}
          {data.biography && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-[#667085]">
              {data.biography}
            </p>
          )}
          {data.keySkills.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                Key Skills / Talent
              </p>
              <div className="flex flex-wrap gap-1.5">
                {data.keySkills.map((skill) => (
                  <Badge key={skill} variant="neutral">
                    {skill}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          {data.futureAspirations && (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                Future Aspirations
              </p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#14243A]">
                {data.futureAspirations}
              </p>
            </div>
          )}
        </div>
      </ProfileSectionCard>

      {/* 6. Talent Journey */}
      {data.talentJourney && (
        <ProfileSectionCard
          id="talent-journey"
          title="Talent Journey"
          subtitle="Early curiosity, dedication & milestones"
          iconTone="emerald"
          icon={<Compass className="h-4.5 w-4.5" />}
        >
          <p className="whitespace-pre-line text-sm leading-relaxed text-[#14243A]">
            {data.talentJourney}
          </p>
        </ProfileSectionCard>
      )}

      {/* 7. Area of Excellence */}
      {data.areaOfExcellence && (
        <ProfileSectionCard
          id="area-of-excellence"
          title="Area of Excellence"
          subtitle="Recognized discipline & prodigy specialization"
          iconTone="gold"
          icon={<Sparkles className="h-4.5 w-4.5" />}
        >
          <p className="text-sm font-semibold leading-relaxed text-[#14243A]">
            {data.areaOfExcellence}
          </p>
        </ProfileSectionCard>
      )}

      {/* 8. Achievements & Recognition */}
      {data.achievements.length > 0 && (
        <ProfileSectionCard
          id="achievements"
          title="Achievements & Recognition"
          subtitle="Competitions, medals, records & official honors"
          iconTone="gold"
          icon={<Award className="h-4.5 w-4.5" />}
          rightSlot={
            <Badge variant="outline" className="bg-white">
              {data.achievements.length}
            </Badge>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {data.achievements.map((ach, idx) => {
              const subtitleParts = [ach.competitionName, ach.organization].filter(Boolean);
              const badgeParts = [ach.rankOrResult, ach.year].filter(Boolean);
              return (
                <EncyclopediaEntryCard
                  key={`${ach.title}-${idx}`}
                  title={ach.title}
                  subtitle={subtitleParts.join(" · ") || undefined}
                  metaBadge={badgeParts.join(" · ") || undefined}
                  description={ach.description}
                  imageUrl={ach.imageUrl}
                  link={ach.link}
                  linkLabel="Official Reference"
                />
              );
            })}
          </div>
        </ProfileSectionCard>
      )}

      {/* 9. Talent Showcase */}
      {data.talentShowcase.length > 0 && (
        <ProfileSectionCard
          id="talent-showcase"
          title="Talent Showcase"
          subtitle="Paintings, inventions, projects, medals & record certificates"
          iconTone="emerald"
          icon={<Trophy className="h-4.5 w-4.5" />}
          rightSlot={
            <Badge variant="outline" className="bg-white">
              {data.talentShowcase.length}
            </Badge>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {data.talentShowcase.map((item, idx) => (
              <EncyclopediaEntryCard
                key={`${item.title}-${idx}`}
                title={item.title}
                description={item.description}
                imageUrl={item.imageUrl}
                link={item.link}
                linkLabel="View Showcase"
              />
            ))}
          </div>
        </ProfileSectionCard>
      )}

      {/* 10. Media & Publications */}
      {data.mediaPublications.length > 0 && (
        <ProfileSectionCard
          id="media-publications"
          title="Media & Publications"
          subtitle="Editorial articles, press stories & recognitions"
          icon={<BookOpen className="h-4.5 w-4.5" />}
          rightSlot={
            <Badge variant="outline" className="bg-white">
              {data.mediaPublications.length}
            </Badge>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {data.mediaPublications.map((pub, idx) => (
              <EncyclopediaEntryCard
                key={`${pub.title}-${idx}`}
                title={pub.title}
                subtitle={pub.publisher}
                metaBadge={pub.year || undefined}
                imageUrl={pub.imageUrl}
                link={pub.link}
                linkLabel="Read Article"
              />
            ))}
          </div>
        </ProfileSectionCard>
      )}
    </>
  );
}
