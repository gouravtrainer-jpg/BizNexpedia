import { z } from "zod";
import { sanitizeExternalUrl } from "@/lib/utils";
import type {
  CategoryField,
  DoctorCollaborationType,
  DoctorConsultationMode,
  DoctorPublicationEntry,
  Profile,
  ProfileFieldValue,
} from "@/types/database";

export const DOCTOR_QUALIFICATION_OPTIONS = [
  "MBBS",
  "MD",
  "MS",
  "BDS",
  "MDS",
  "DM",
  "MCh",
  "DNB",
  "BAMS",
  "BHMS",
  "BUMS",
  "Fellowship",
] as const;

export const DOCTOR_SPECIALIZATION_OPTIONS = [
  "General Medicine",
  "Cardiology",
  "Dermatology",
  "Pediatrics",
  "Orthopedics",
  "Gynecology & Obstetrics",
  "Neurology",
  "Ophthalmology",
  "ENT",
  "Psychiatry",
  "Dentistry",
  "General Surgery",
  "Oncology",
  "Gastroenterology",
  "Pulmonology",
  "Urology",
  "Endocrinology",
  "Radiology",
  "Ayurveda",
  "Homeopathy",
] as const;

export const DOCTOR_CONSULTATION_MODES: readonly DoctorConsultationMode[] = [
  "Online",
  "Offline",
  "Both",
] as const;

export const DOCTOR_COLLABORATION_TYPES: readonly DoctorCollaborationType[] = [
  "Guest Lecture",
  "Podcast",
  "Webinar",
  "Health Camp",
  "Conference",
  "Other",
] as const;

export const DOCTOR_DECLARATION_TEXT =
  "I confirm that the information provided is true and accurate to the best of my knowledge and agree to the BizNexPedia Terms & Conditions and Privacy Policy.";

const CONSULTATION_SET = new Set<string>(DOCTOR_CONSULTATION_MODES);
const COLLABORATION_SET = new Set<string>(DOCTOR_COLLABORATION_TYPES);

const publicationItemSchema = z.object({
  name: z.string().trim().min(1, "Publication name is required").max(200),
  link: z
    .string()
    .trim()
    .max(400)
    .optional()
    .or(z.literal("")),
});

function toCleanString(val: unknown, maxLen = 500): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function toCleanStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return Array.from(
      new Set(
        val
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      )
    );
  }
  if (typeof val === "string") {
    return Array.from(
      new Set(
        val
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
  }
  return [];
}

function toBoolean(val: unknown): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const lower = val.trim().toLowerCase();
    return lower === "true" || lower === "yes" || lower === "1";
  }
  return false;
}

export function sanitizeDoctorPublications(raw: unknown): {
  items: DoctorPublicationEntry[];
  error?: string;
} {
  if (!raw || (Array.isArray(raw) && raw.length === 0)) {
    return { items: [] };
  }

  let parsedRaw = raw;
  if (typeof raw === "string") {
    try {
      parsedRaw = JSON.parse(raw);
    } catch {
      return { items: [], error: "Books / Publications data is invalid." };
    }
  }

  if (!Array.isArray(parsedRaw)) {
    return { items: [], error: "Books / Publications must be a list." };
  }

  if (parsedRaw.length > 25) {
    return { items: [], error: "Maximum 25 publications are allowed." };
  }

  const sanitized: DoctorPublicationEntry[] = [];
  for (let i = 0; i < parsedRaw.length; i += 1) {
    const row = parsedRaw[i];
    if (!row || typeof row !== "object") continue;

    const rawName = toCleanString((row as { name?: unknown }).name, 200);
    const rawLink = toCleanString((row as { link?: unknown }).link, 400);

    if (!rawName && !rawLink) continue;

    const checked = publicationItemSchema.safeParse({ name: rawName, link: rawLink });
    if (!checked.success) {
      return {
        items: [],
        error: `Publication #${i + 1}: ${checked.error.issues[0]?.message || "Invalid entry"}`,
      };
    }

    let safeLink = "";
    if (rawLink) {
      const normalized = sanitizeExternalUrl(rawLink);
      if (!normalized) {
        return {
          items: [],
          error: `Publication #${i + 1} has an invalid Amazon or website URL.`,
        };
      }
      safeLink = normalized;
    }

    sanitized.push({ name: checked.data.name, link: safeLink });
  }

  return { items: sanitized };
}

export function normalizeDoctorFieldValues(rawFieldValues: Record<string, unknown>): {
  fieldValues: Record<string, unknown>;
  error?: string;
} {
  const pubResult = sanitizeDoctorPublications(rawFieldValues.books_publications);
  if (pubResult.error) {
    return { fieldValues: {}, error: pubResult.error };
  }

  const rawExp = rawFieldValues.total_experience_years;
  let experienceStr = "";
  if (rawExp !== undefined && rawExp !== null && String(rawExp).trim() !== "") {
    const parsedNum = Number(rawExp);
    if (!Number.isFinite(parsedNum) || parsedNum < 0 || parsedNum > 80) {
      return {
        fieldValues: {},
        error: "Total Experience must be a valid number of years (0–80).",
      };
    }
    experienceStr = String(Math.floor(parsedNum));
  }

  const consultationRaw = toCleanString(rawFieldValues.consultation_mode, 40);
  if (consultationRaw && !CONSULTATION_SET.has(consultationRaw)) {
    return {
      fieldValues: {},
      error: "Consultation Mode must be Online, Offline, or Both.",
    };
  }

  const availableForCollaboration = toBoolean(rawFieldValues.available_for_collaboration);
  const rawCollabTypes = toCleanStringArray(rawFieldValues.collaboration_types);
  const filteredCollabTypes = availableForCollaboration
    ? rawCollabTypes.filter((item) => COLLABORATION_SET.has(item))
    : [];

  return {
    fieldValues: {
      languages_known: toCleanStringArray(rawFieldValues.languages_known),
      medical_qualification: toCleanString(rawFieldValues.medical_qualification, 200),
      specialization: toCleanString(rawFieldValues.specialization, 140),
      total_experience_years: experienceStr,
      medical_registration_number: toCleanString(rawFieldValues.medical_registration_number, 120),
      medical_registration_council: toCleanString(rawFieldValues.medical_registration_council, 200),
      hospital_clinic_name: toCleanString(rawFieldValues.hospital_clinic_name, 200),
      current_designation: toCleanString(rawFieldValues.current_designation, 160),
      practice_city: toCleanString(rawFieldValues.practice_city, 100),
      consultation_mode: consultationRaw,
      achievements_summary: toCleanString(rawFieldValues.achievements_summary, 4000),
      books_publications: pubResult.items,
      available_for_collaboration: availableForCollaboration,
      collaboration_types: filteredCollabTypes,
      declaration_accepted: toBoolean(rawFieldValues.declaration_accepted),
    },
  };
}

export function validateDoctorSubmission(params: {
  displayName?: string | null;
  overview?: string | null;
  city?: string | null;
  state?: string | null;
  fieldValues: Record<string, unknown>;
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const fv = params.fieldValues;

  if (!toCleanString(params.displayName, 160) || toCleanString(params.displayName, 160).length < 2) {
    errors.push("Full Name is required.");
  }
  if (!toCleanString(params.city, 100)) {
    errors.push("City (Basic & Personal Details) is required.");
  }
  if (!toCleanString(params.state, 100)) {
    errors.push("State / UT is required.");
  }
  if (!toCleanString(fv.medical_qualification, 200)) {
    errors.push("Medical Qualification is required.");
  }
  if (!toCleanString(fv.specialization, 140)) {
    errors.push("Specialization is required.");
  }
  if (!toCleanString(fv.medical_registration_number, 120)) {
    errors.push("Medical Registration Number is required.");
  }
  if (!toCleanString(fv.medical_registration_council, 200)) {
    errors.push("Medical Registration Council is required.");
  }
  if (!toCleanString(params.overview, 1500)) {
    errors.push("Short Professional Biography is required.");
  }
  if (!toCleanString(fv.hospital_clinic_name, 200)) {
    errors.push("Hospital or Clinic Name is required.");
  }
  const mode = toCleanString(fv.consultation_mode, 40);
  if (!mode || !CONSULTATION_SET.has(mode)) {
    errors.push("Please select a valid Consultation Mode (Online, Offline, or Both).");
  }

  const pubCheck = sanitizeDoctorPublications(fv.books_publications);
  if (pubCheck.error) {
    errors.push(pubCheck.error);
  }

  if (!toBoolean(fv.declaration_accepted)) {
    errors.push("You must accept the declaration before submitting your Doctor profile for review.");
  }

  return { ok: errors.length === 0, errors };
}

export interface DoctorViewData {
  languages: string[];
  medicalQualification: string;
  specialization: string;
  experienceYears: string;
  medicalRegistrationNumber: string;
  medicalRegistrationCouncil: string;
  biography: string;
  hospitalClinicName: string;
  currentDesignation: string;
  practiceAddress: string;
  practiceCity: string;
  consultationMode: string;
  achievements: string;
  publications: DoctorPublicationEntry[];
  availableForCollaboration: boolean;
  collaborationTypes: string[];
  declarationAccepted: boolean;
}

export function extractDoctorViewData(
  profile: Pick<Profile, "overview" | "address_line1" | "city" | "primary_industry_or_role">,
  fieldValues: Array<ProfileFieldValue & { field?: CategoryField | null }>
): DoctorViewData {
  const byKey = new Map<string, unknown>();
  for (const fv of fieldValues) {
    const key = fv.field?.field_key;
    if (key) {
      byKey.set(key, fv.value_json ?? fv.value_text ?? "");
    }
  }

  const pubResult = sanitizeDoctorPublications(byKey.get("books_publications"));
  const available = toBoolean(byKey.get("available_for_collaboration"));
  const collabTypes = available
    ? toCleanStringArray(byKey.get("collaboration_types"))
    : [];

  return {
    languages: toCleanStringArray(byKey.get("languages_known")),
    medicalQualification: toCleanString(byKey.get("medical_qualification"), 200),
    specialization:
      toCleanString(byKey.get("specialization"), 140) ||
      toCleanString(profile.primary_industry_or_role, 140),
    experienceYears: toCleanString(byKey.get("total_experience_years"), 20),
    medicalRegistrationNumber: toCleanString(byKey.get("medical_registration_number"), 120),
    medicalRegistrationCouncil: toCleanString(byKey.get("medical_registration_council"), 200),
    biography: toCleanString(profile.overview, 1500),
    hospitalClinicName: toCleanString(byKey.get("hospital_clinic_name"), 200),
    currentDesignation: toCleanString(byKey.get("current_designation"), 160),
    practiceAddress: toCleanString(profile.address_line1, 200),
    practiceCity: toCleanString(byKey.get("practice_city"), 100) || toCleanString(profile.city, 100),
    consultationMode: toCleanString(byKey.get("consultation_mode"), 40),
    achievements: toCleanString(byKey.get("achievements_summary"), 4000),
    publications: pubResult.items,
    availableForCollaboration: available,
    collaborationTypes: collabTypes,
    declarationAccepted: toBoolean(byKey.get("declaration_accepted")),
  };
}
