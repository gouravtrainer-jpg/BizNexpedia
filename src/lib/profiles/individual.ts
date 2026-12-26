import { z } from "zod";
import { sanitizeExternalUrl } from "@/lib/utils";
import type {
  CategoryField,
  IndividualBookEntry,
  IndividualCollaborationType,
  IndividualEmploymentType,
  IndividualExperienceEntry,
  IndividualProfessionalCategory,
  IndividualProjectEntry,
  IndividualQualificationEntry,
  IndividualWorkingMode,
  Profile,
  ProfileFieldValue,
} from "@/types/database";

export const INDIVIDUAL_PROFESSIONAL_CATEGORIES: readonly IndividualProfessionalCategory[] = [
  "Trainer",
  "Teacher",
  "Educator",
  "Coach",
  "Speaker",
  "Consultant",
  "Other",
] as const;

export const INDIVIDUAL_EMPLOYMENT_TYPES: readonly IndividualEmploymentType[] = [
  "Full-time",
  "Part-time",
  "Freelance",
  "Self-employed",
  "Contract",
  "Other",
] as const;

export const INDIVIDUAL_WORKING_MODES: readonly IndividualWorkingMode[] = [
  "Online",
  "Offline",
  "Both",
] as const;

export const INDIVIDUAL_SPECIALIZATION_SUGGESTIONS = [
  "Corporate Training & L&D",
  "Academic Teaching & Pedagogy",
  "Leadership & Executive Coaching",
  "Soft Skills & Communication",
  "Technology & Software Engineering",
  "AI, Data Science & Analytics",
  "Finance, Fintech & Economics",
  "Healthcare & Wellness Education",
  "Public Policy & Governance",
  "Legal & Constitutional Studies",
  "Entrepreneurship & Startup Mentoring",
  "Career Counselling & Placement",
] as const;

export const INDIVIDUAL_SERVICE_OPTIONS = [
  "Corporate Training",
  "Academic Teaching",
  "Workshop Facilitation",
  "Keynote Speaking",
  "1-on-1 Coaching & Mentoring",
  "Curriculum Design",
  "Leadership Advisory",
  "Domain & Technical Consulting",
  "Career Guidance",
  "Other",
] as const;

export const INDIVIDUAL_COLLABORATION_OPTIONS: readonly IndividualCollaborationType[] = [
  "Guest Lecture",
  "Podcast",
  "Webinar",
  "Workshop",
  "Corporate Training",
  "Panel Discussion",
  "Conference",
  "Mentorship",
  "Other",
] as const;

const PROFESSIONAL_CAT_SET = new Set<string>(INDIVIDUAL_PROFESSIONAL_CATEGORIES);
const EMPLOYMENT_TYPE_SET = new Set<string>(INDIVIDUAL_EMPLOYMENT_TYPES);
const WORKING_MODE_SET = new Set<string>(INDIVIDUAL_WORKING_MODES);
const SERVICE_OPTION_SET = new Set<string>(INDIVIDUAL_SERVICE_OPTIONS);
const COLLABORATION_SET = new Set<string>(INDIVIDUAL_COLLABORATION_OPTIONS);

const MIN_YEAR = 1950;
const MAX_YEAR = new Date().getUTCFullYear() + 10;

const bookItemSchema = z.object({
  name: z.string().trim().min(1, "Book Name is required").max(200),
  link: z.string().trim().max(400).optional().or(z.literal("")),
});

function toCleanString(val: unknown, maxLen = 500): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function toUniqueCleanArray(val: unknown, maxItems = 40, maxItemLen = 120): string[] {
  const rawList: string[] = Array.isArray(val)
    ? val.map((item) => (typeof item === "string" ? item.trim() : ""))
    : typeof val === "string"
    ? val.split(",").map((item) => item.trim())
    : [];

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const clean = item.slice(0, maxItemLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function toBoolean(val: unknown): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const lower = val.trim().toLowerCase();
    return lower === "true" || lower === "yes" || lower === "1";
  }
  return false;
}

function parseJsonArrayInput(raw: unknown): { ok: true; list: unknown[] } | { ok: false } {
  if (!raw || (Array.isArray(raw) && raw.length === 0)) {
    return { ok: true, list: [] };
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, list: [] };
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return { ok: true, list: parsed };
      return { ok: false };
    } catch {
      return { ok: false };
    }
  }
  if (Array.isArray(raw)) return { ok: true, list: raw };
  return { ok: false };
}

function parseNonNegativeInt(
  raw: unknown,
  label: string,
  maxVal: number
): { value: string; error?: string } {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return { value: "" };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > maxVal) {
    return {
      value: "",
      error: `${label} must be a non-negative number (0–${maxVal.toLocaleString("en-IN")}).`,
    };
  }
  return { value: String(Math.floor(num)) };
}

export function sanitizeIndividualQualifications(raw: unknown): {
  items: IndividualQualificationEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) {
    return { items: [], error: "Qualifications data is invalid." };
  }
  if (parsed.list.length > 20) {
    return { items: [], error: "Maximum 20 qualification entries are allowed." };
  }

  const items: IndividualQualificationEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;
    const qualificationName = toCleanString(
      (row as { qualificationName?: unknown }).qualificationName,
      160
    );
    const universityOrInstitute = toCleanString(
      (row as { universityOrInstitute?: unknown }).universityOrInstitute,
      200
    );
    const rawYear = (row as { completionYear?: unknown }).completionYear;
    const yearStr =
      rawYear !== undefined && rawYear !== null ? String(rawYear).trim().slice(0, 10) : "";

    if (!qualificationName && !universityOrInstitute && !yearStr) {
      continue;
    }

    if (!qualificationName) {
      return { items: [], error: `Qualification #${i + 1}: Qualification Name is required.` };
    }

    let normalizedYear = "";
    if (yearStr) {
      const y = Number(yearStr);
      if (!Number.isInteger(y) || y < MIN_YEAR || y > MAX_YEAR) {
        return {
          items: [],
          error: `Qualification #${i + 1}: Completion Year must be between ${MIN_YEAR} and ${MAX_YEAR}.`,
        };
      }
      normalizedYear = String(y);
    }

    items.push({
      qualificationName,
      universityOrInstitute,
      completionYear: normalizedYear,
    });
  }

  return { items };
}

export function sanitizeIndividualExperiences(raw: unknown): {
  items: IndividualExperienceEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) {
    return { items: [], error: "Professional Experience data is invalid." };
  }
  if (parsed.list.length > 25) {
    return { items: [], error: "Maximum 25 experience entries are allowed." };
  }

  const currentYear = new Date().getUTCFullYear() + 1;
  const items: IndividualExperienceEntry[] = [];

  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;

    const organizationName = toCleanString(
      (row as { organizationName?: unknown }).organizationName,
      180
    );
    const designation = toCleanString((row as { designation?: unknown }).designation, 160);
    const rawStart = (row as { startYear?: unknown }).startYear;
    const rawEnd = (row as { endYear?: unknown }).endYear;
    const startStr = rawStart !== undefined && rawStart !== null ? String(rawStart).trim() : "";
    const currentlyWorking = toBoolean(
      (row as { currentlyWorking?: unknown }).currentlyWorking
    );
    const endStr =
      !currentlyWorking && rawEnd !== undefined && rawEnd !== null ? String(rawEnd).trim() : "";
    const rolesAndResponsibilities = toCleanString(
      (row as { rolesAndResponsibilities?: unknown }).rolesAndResponsibilities,
      1500
    );

    if (
      !organizationName &&
      !designation &&
      !startStr &&
      !endStr &&
      !rolesAndResponsibilities &&
      !currentlyWorking
    ) {
      continue;
    }

    if (!organizationName) {
      return {
        items: [],
        error: `Experience #${i + 1}: Organization / Institute Name is required.`,
      };
    }
    if (!designation) {
      return {
        items: [],
        error: `Experience #${i + 1}: Designation is required.`,
      };
    }

    let parsedStart: number | null = null;
    if (startStr) {
      const y = Number(startStr);
      if (!Number.isInteger(y) || y < MIN_YEAR || y > currentYear) {
        return {
          items: [],
          error: `Experience #${i + 1}: Start Year must be between ${MIN_YEAR} and ${currentYear}.`,
        };
      }
      parsedStart = y;
    }

    let parsedEnd: number | null = null;
    if (!currentlyWorking && endStr) {
      const y = Number(endStr);
      if (!Number.isInteger(y) || y < MIN_YEAR || y > currentYear) {
        return {
          items: [],
          error: `Experience #${i + 1}: End Year must be between ${MIN_YEAR} and ${currentYear}.`,
        };
      }
      parsedEnd = y;
    }

    if (parsedStart !== null && parsedEnd !== null && parsedEnd < parsedStart) {
      return {
        items: [],
        error: `Experience #${i + 1}: End Year cannot be earlier than Start Year.`,
      };
    }

    items.push({
      organizationName,
      designation,
      startYear: parsedStart !== null ? String(parsedStart) : "",
      endYear: currentlyWorking ? "" : parsedEnd !== null ? String(parsedEnd) : "",
      currentlyWorking,
      rolesAndResponsibilities,
    });
  }

  return { items };
}

export function sanitizeIndividualBooks(raw: unknown): {
  items: IndividualBookEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) {
    return { items: [], error: "Books Authored data is invalid." };
  }
  if (parsed.list.length > 25) {
    return { items: [], error: "Maximum 25 books are allowed." };
  }

  const items: IndividualBookEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;

    const rawName = toCleanString((row as { name?: unknown }).name, 200);
    const rawLink = toCleanString((row as { link?: unknown }).link, 400);
    if (!rawName && !rawLink) continue;

    const checked = bookItemSchema.safeParse({ name: rawName, link: rawLink });
    if (!checked.success) {
      return {
        items: [],
        error: `Book #${i + 1}: ${checked.error.issues[0]?.message || "Invalid book entry"}`,
      };
    }

    let safeLink = "";
    if (rawLink) {
      const normalized = sanitizeExternalUrl(rawLink);
      if (!normalized) {
        return {
          items: [],
          error: `Book #${i + 1} has an invalid Amazon or website URL.`,
        };
      }
      safeLink = normalized;
    }

    items.push({ name: checked.data.name, link: safeLink });
  }

  return { items };
}

export function sanitizeIndividualProjects(raw: unknown): {
  items: IndividualProjectEntry[];
  error?: string;
} {
  const parsed = parseJsonArrayInput(raw);
  if (!parsed.ok) {
    return { items: [], error: "Projects data is invalid." };
  }
  if (parsed.list.length > 25) {
    return { items: [], error: "Maximum 25 project entries are allowed." };
  }

  const items: IndividualProjectEntry[] = [];
  for (let i = 0; i < parsed.list.length; i += 1) {
    const row = parsed.list[i];
    if (!row || typeof row !== "object") continue;

    const name = toCleanString((row as { name?: unknown }).name, 160);
    const description = toCleanString((row as { description?: unknown }).description, 1000);
    const rawUrl = toCleanString((row as { url?: unknown }).url, 400);

    if (!name && !description && !rawUrl) continue;
    if (!name) {
      return { items: [], error: `Project #${i + 1}: Project Name is required.` };
    }

    let safeUrl = "";
    if (rawUrl) {
      const normalized = sanitizeExternalUrl(rawUrl);
      if (!normalized) {
        return {
          items: [],
          error: `Project #${i + 1} has an invalid Project URL.`,
        };
      }
      safeUrl = normalized;
    }

    items.push({ name, description, url: safeUrl });
  }

  return { items };
}

export function normalizeIndividualFieldValues(rawFieldValues: Record<string, unknown>): {
  fieldValues: Record<string, unknown>;
  error?: string;
} {
  const profCat = toCleanString(rawFieldValues.professional_category, 60);
  if (profCat && !PROFESSIONAL_CAT_SET.has(profCat)) {
    return { fieldValues: {}, error: "Invalid Professional Category selected." };
  }

  const empType = toCleanString(rawFieldValues.employment_type, 60);
  if (empType && !EMPLOYMENT_TYPE_SET.has(empType)) {
    return { fieldValues: {}, error: "Invalid Employment Type selected." };
  }

  const workMode = toCleanString(rawFieldValues.working_mode, 40);
  if (workMode && !WORKING_MODE_SET.has(workMode)) {
    return { fieldValues: {}, error: "Working Mode must be Online, Offline, or Both." };
  }

  const expYearsRes = parseNonNegativeInt(
    rawFieldValues.total_experience_years,
    "Total Years of Experience",
    80
  );
  if (expYearsRes.error) return { fieldValues: {}, error: expYearsRes.error };

  const workshopsRes = parseNonNegativeInt(
    rawFieldValues.total_workshops_conducted,
    "Total Workshops Conducted",
    100000
  );
  if (workshopsRes.error) return { fieldValues: {}, error: workshopsRes.error };

  const participantsRes = parseNonNegativeInt(
    rawFieldValues.total_participants_trained,
    "Total Participants Trained",
    100000000
  );
  if (participantsRes.error) return { fieldValues: {}, error: participantsRes.error };

  const orgsRes = parseNonNegativeInt(
    rawFieldValues.total_organizations_served,
    "Total Organizations Served",
    100000
  );
  if (orgsRes.error) return { fieldValues: {}, error: orgsRes.error };

  const qualRes = sanitizeIndividualQualifications(rawFieldValues.qualifications_list);
  if (qualRes.error) return { fieldValues: {}, error: qualRes.error };

  const expListRes = sanitizeIndividualExperiences(rawFieldValues.experience_entries);
  if (expListRes.error) return { fieldValues: {}, error: expListRes.error };

  const booksRes = sanitizeIndividualBooks(rawFieldValues.books_authored);
  if (booksRes.error) return { fieldValues: {}, error: booksRes.error };

  const projectsRes = sanitizeIndividualProjects(rawFieldValues.projects_list);
  if (projectsRes.error) return { fieldValues: {}, error: projectsRes.error };

  const coreSkills = toUniqueCleanArray(rawFieldValues.core_skills, 40, 80);
  const legacyExpertise = toUniqueCleanArray(rawFieldValues.expertise_areas, 40, 80);
  const syncedExpertise = legacyExpertise.length > 0 ? legacyExpertise : coreSkills;

  const rawServices = toUniqueCleanArray(rawFieldValues.services_offered, 20, 100).filter(
    (s) => SERVICE_OPTION_SET.has(s)
  );
  const servicesOther = rawServices.includes("Other")
    ? toCleanString(rawFieldValues.services_offered_other, 200)
    : "";

  const availableForCollaboration = toBoolean(rawFieldValues.available_for_collaboration);
  const collabTypes = availableForCollaboration
    ? toUniqueCleanArray(rawFieldValues.collaboration_types, 15, 80).filter((c) =>
        COLLABORATION_SET.has(c)
      )
    : [];

  return {
    fieldValues: {
      // Legacy keys strictly preserved
      current_role_title: toCleanString(rawFieldValues.current_role_title, 160),
      affiliated_organisation: toCleanString(rawFieldValues.affiliated_organisation, 200),
      expertise_areas: syncedExpertise,
      education_summary: toCleanString(rawFieldValues.education_summary, 2000),
      notable_achievements: toCleanString(rawFieldValues.notable_achievements, 4000),
      languages_known: toUniqueCleanArray(rawFieldValues.languages_known, 25, 60),

      // Enhanced IND fields
      professional_category: profCat,
      total_experience_years: expYearsRes.value,
      employment_type: empType,
      working_mode: workMode,
      specialization: toUniqueCleanArray(rawFieldValues.specialization, 20, 120),
      core_skills: coreSkills.length > 0 ? coreSkills : legacyExpertise,
      subjects_topics: toUniqueCleanArray(rawFieldValues.subjects_topics, 40, 100),
      qualifications_list: qualRes.items,
      certifications_list: toUniqueCleanArray(rawFieldValues.certifications_list, 30, 180),
      experience_entries: expListRes.items,
      total_workshops_conducted: workshopsRes.value,
      total_participants_trained: participantsRes.value,
      total_organizations_served: orgsRes.value,
      speaking_engagements: toUniqueCleanArray(rawFieldValues.speaking_engagements, 30, 220),
      books_authored: booksRes.items,
      services_offered: rawServices,
      services_offered_other: servicesOther,
      available_for_collaboration: availableForCollaboration,
      collaboration_types: collabTypes,
      career_highlights: toCleanString(rawFieldValues.career_highlights, 4000),
      projects_list: projectsRes.items,
    },
  };
}

export function validateIndividualSubmission(params: {
  displayName?: string | null;
  overview?: string | null;
  city?: string | null;
  state?: string | null;
  fieldValues: Record<string, unknown>;
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const fv = params.fieldValues;

  if (!toCleanString(params.displayName, 160) || toCleanString(params.displayName, 160).length < 2) {
    errors.push("Official Name is required.");
  }
  if (!toCleanString(params.overview, 1500)) {
    errors.push("Encyclopedia Overview is required.");
  }
  if (!toCleanString(params.city, 100)) {
    errors.push("City is required.");
  }
  if (!toCleanString(params.state, 100)) {
    errors.push("State / UT is required.");
  }

  const hasRoleOrCategory =
    Boolean(toCleanString(fv.current_role_title, 160)) ||
    Boolean(toCleanString(fv.professional_category, 60));
  if (!hasRoleOrCategory) {
    errors.push("Provide your Current Role / Designation or Professional Category.");
  }

  const hasSkillsOrExpertise =
    toUniqueCleanArray(fv.core_skills).length > 0 ||
    toUniqueCleanArray(fv.expertise_areas).length > 0 ||
    toUniqueCleanArray(fv.specialization).length > 0;
  if (!hasSkillsOrExpertise) {
    errors.push("Add at least one Core Skill, Specialization, or Area of Expertise.");
  }

  const norm = normalizeIndividualFieldValues(fv);
  if (norm.error) {
    errors.push(norm.error);
  }

  return { ok: errors.length === 0, errors };
}

export interface IndividualViewData {
  currentRoleTitle: string;
  affiliatedOrganisation: string;
  professionalCategory: string;
  experienceYears: string;
  employmentType: string;
  workingMode: string;
  languages: string[];
  specializations: string[];
  coreSkills: string[];
  legacyExpertiseAreas: string[];
  subjectsTopics: string[];
  qualifications: IndividualQualificationEntry[];
  legacyEducationSummary: string;
  certifications: string[];
  experiences: IndividualExperienceEntry[];
  workshopsConducted: string;
  participantsTrained: string;
  organizationsServed: string;
  notableAchievements: string;
  speakingEngagements: string[];
  booksAuthored: IndividualBookEntry[];
  servicesOffered: string[];
  servicesOfferedOther: string;
  availableForCollaboration: boolean;
  collaborationTypes: string[];
  careerHighlights: string;
  projects: IndividualProjectEntry[];
}

export function extractIndividualViewData(
  profile: Pick<Profile, "primary_industry_or_role">,
  fieldValues: Array<ProfileFieldValue & { field?: CategoryField | null }>
): IndividualViewData {
  const byKey = new Map<string, unknown>();
  for (const fv of fieldValues) {
    const key = fv.field?.field_key;
    if (key) {
      byKey.set(key, fv.value_json ?? fv.value_text ?? "");
    }
  }

  const qualRes = sanitizeIndividualQualifications(byKey.get("qualifications_list"));
  const expRes = sanitizeIndividualExperiences(byKey.get("experience_entries"));
  const booksRes = sanitizeIndividualBooks(byKey.get("books_authored"));
  const projRes = sanitizeIndividualProjects(byKey.get("projects_list"));

  const coreSkills = toUniqueCleanArray(byKey.get("core_skills"));
  const legacyExpertiseAreas = toUniqueCleanArray(byKey.get("expertise_areas"));
  const rawServices = toUniqueCleanArray(byKey.get("services_offered"));
  const available = toBoolean(byKey.get("available_for_collaboration"));

  return {
    currentRoleTitle:
      toCleanString(byKey.get("current_role_title"), 160) ||
      toCleanString(profile.primary_industry_or_role, 160),
    affiliatedOrganisation: toCleanString(byKey.get("affiliated_organisation"), 200),
    professionalCategory: toCleanString(byKey.get("professional_category"), 60),
    experienceYears: toCleanString(byKey.get("total_experience_years"), 20),
    employmentType: toCleanString(byKey.get("employment_type"), 60),
    workingMode: toCleanString(byKey.get("working_mode"), 40),
    languages: toUniqueCleanArray(byKey.get("languages_known")),
    specializations: toUniqueCleanArray(byKey.get("specialization")),
    coreSkills: coreSkills.length > 0 ? coreSkills : legacyExpertiseAreas,
    legacyExpertiseAreas,
    subjectsTopics: toUniqueCleanArray(byKey.get("subjects_topics")),
    qualifications: qualRes.items,
    legacyEducationSummary: toCleanString(byKey.get("education_summary"), 2000),
    certifications: toUniqueCleanArray(byKey.get("certifications_list")),
    experiences: expRes.items,
    workshopsConducted: toCleanString(byKey.get("total_workshops_conducted"), 20),
    participantsTrained: toCleanString(byKey.get("total_participants_trained"), 20),
    organizationsServed: toCleanString(byKey.get("total_organizations_served"), 20),
    notableAchievements: toCleanString(byKey.get("notable_achievements"), 4000),
    speakingEngagements: toUniqueCleanArray(byKey.get("speaking_engagements")),
    booksAuthored: booksRes.items,
    servicesOffered: rawServices,
    servicesOfferedOther: rawServices.includes("Other")
      ? toCleanString(byKey.get("services_offered_other"), 200)
      : "",
    availableForCollaboration: available,
    collaborationTypes: available
      ? toUniqueCleanArray(byKey.get("collaboration_types"))
      : [],
    careerHighlights: toCleanString(byKey.get("career_highlights"), 4000),
    projects: projRes.items,
  };
}
