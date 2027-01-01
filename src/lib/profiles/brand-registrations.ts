import type {
  BrandAdditionalRegistrationType,
  BrandMainRegistrationType,
  BrandRegistrationGroup,
  BrandRegistrationRecord,
  BrandRegistrationType,
  PublicBrandRegistration,
} from "@/types/database";

export interface BrandMainRegistrationDefinition {
  type: BrandMainRegistrationType;
  label: string;
  placeholder: string;
  hint: string;
}

export const BRAND_MAIN_REGISTRATIONS: readonly BrandMainRegistrationDefinition[] = [
  {
    type: "gst",
    label: "GST Registration",
    placeholder: "e.g. 27AABCU9603R1ZM",
    hint: "Goods & Services Tax Identification Number (GSTIN)",
  },
  {
    type: "udyam",
    label: "Udyam Registration (MSME)",
    placeholder: "e.g. UDYAM-MH-26-0012345",
    hint: "Ministry of MSME Udyam / Udyog Aadhaar number",
  },
  {
    type: "gomasta",
    label: "Gomasta / Shop & Establishment",
    placeholder: "e.g. MH/MUM/SE/2021/10452",
    hint: "Municipal or State Shops & Establishments Act licence",
  },
  {
    type: "startup_india",
    label: "Startup India / DPIIT Registration",
    placeholder: "e.g. DIPP123456",
    hint: "DPIIT Recognition / Certificate of Recognition number",
  },
] as const;

export interface BrandAdditionalRegistrationOption {
  type: BrandAdditionalRegistrationType;
  label: string;
  placeholder: string;
  defaultAuthority: string;
}

export const BRAND_ADDITIONAL_REGISTRATION_OPTIONS: readonly BrandAdditionalRegistrationOption[] = [
  {
    type: "trademark",
    label: "Trademark Registration",
    placeholder: "e.g. TM Application / Registration No. 4912304",
    defaultAuthority: "Controller General of Patents, Designs & Trade Marks",
  },
  {
    type: "fssai",
    label: "FSSAI Registration",
    placeholder: "e.g. 11521001000123",
    defaultAuthority: "Food Safety and Standards Authority of India (FSSAI)",
  },
  {
    type: "iso",
    label: "ISO Certification",
    placeholder: "e.g. ISO 9001:2015 / Cert No. IN-10294",
    defaultAuthority: "Accredited Certification Body",
  },
  {
    type: "cin",
    label: "CIN (Corporate Identification Number)",
    placeholder: "e.g. U74999MH2020PTC123456",
    defaultAuthority: "Ministry of Corporate Affairs (MCA)",
  },
  {
    type: "llpin",
    label: "LLPIN (Limited Liability Partnership Identification Number)",
    placeholder: "e.g. AAB-1234",
    defaultAuthority: "Ministry of Corporate Affairs (MCA)",
  },
  {
    type: "iec",
    label: "Import Export Code (IEC)",
    placeholder: "e.g. AABCU9603R",
    defaultAuthority: "Directorate General of Foreign Trade (DGFT)",
  },
  {
    type: "bis",
    label: "BIS Certification",
    placeholder: "e.g. CM/L-1234567",
    defaultAuthority: "Bureau of Indian Standards (BIS)",
  },
  {
    type: "nsic",
    label: "NSIC Registration",
    placeholder: "e.g. NSIC/GP/2023/00123",
    defaultAuthority: "National Small Industries Corporation (NSIC)",
  },
  {
    type: "gem",
    label: "GeM Registration",
    placeholder: "e.g. GEM-SELLER-891023",
    defaultAuthority: "Government e-Marketplace (GeM)",
  },
  {
    type: "rera",
    label: "RERA Registration",
    placeholder: "e.g. P51800001234",
    defaultAuthority: "State Real Estate Regulatory Authority",
  },
  {
    type: "drug_license",
    label: "Drug License",
    placeholder: "e.g. MH-MZ2-123456",
    defaultAuthority: "State Drug Control Authority / CDSCO",
  },
  {
    type: "pollution_control",
    label: "Pollution Control Registration",
    placeholder: "e.g. MPCB/RO/2024/00451",
    defaultAuthority: "Central / State Pollution Control Board",
  },
  {
    type: "other",
    label: "Other Industry Registrations",
    placeholder: "Enter registration or licence number",
    defaultAuthority: "",
  },
] as const;

export const MAIN_REGISTRATION_TYPE_SET = new Set<string>(
  BRAND_MAIN_REGISTRATIONS.map((r) => r.type)
);

export const ADDITIONAL_REGISTRATION_TYPE_SET = new Set<string>(
  BRAND_ADDITIONAL_REGISTRATION_OPTIONS.map((r) => r.type)
);

export const REGISTRATION_MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const REGISTRATION_ALLOWED_DOCUMENT_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export const MIN_REGISTRATION_YEAR = 1800;
export const MAX_REGISTRATION_YEAR = new Date().getUTCFullYear() + 1;

export function getMainRegistrationLabel(type: BrandMainRegistrationType): string {
  return (
    BRAND_MAIN_REGISTRATIONS.find((item) => item.type === type)?.label ?? type
  );
}

export function getAdditionalRegistrationOption(
  type: BrandAdditionalRegistrationType
): BrandAdditionalRegistrationOption {
  return (
    BRAND_ADDITIONAL_REGISTRATION_OPTIONS.find((item) => item.type === type) ??
    BRAND_ADDITIONAL_REGISTRATION_OPTIONS[BRAND_ADDITIONAL_REGISTRATION_OPTIONS.length - 1]
  );
}

export function getRegistrationYearOptions(): number[] {
  const maxYear = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = maxYear; y >= 1900; y -= 1) {
    years.push(y);
  }
  return years;
}

export interface BrandRegistrationInput {
  id?: string;
  registration_group: BrandRegistrationGroup;
  registration_type: BrandRegistrationType;
  registration_name?: string;
  registration_number: string;
  registration_year?: number | string | null;
  issuing_authority?: string | null;
  valid_from?: string | null;
  valid_until?: string | null;
  supporting_document_bucket?: string | null;
  supporting_document_path?: string | null;
  supporting_document_name?: string | null;
  supporting_document_mime?: string | null;
  supporting_document_size_bytes?: number | null;
  additional_information?: string | null;
}

export interface NormalizedBrandRegistrationInput {
  id?: string;
  registration_group: BrandRegistrationGroup;
  registration_type: BrandRegistrationType;
  registration_name: string;
  registration_number: string;
  registration_year: number | null;
  issuing_authority: string;
  valid_from: string | null;
  valid_until: string | null;
  supporting_document_bucket: "verification-documents";
  supporting_document_path: string;
  supporting_document_name: string;
  supporting_document_mime: string;
  supporting_document_size_bytes: number;
  additional_information: string;
  sort_order: number;
}

/**
 * Strips HTML angle brackets & control chars while keeping letters, numbers,
 * spaces, hyphens, slashes, dots, ampersands, and parentheses needed by real statutory numbers.
 */
export function sanitizeRegistrationText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function parseIsoDateOrNull(raw: unknown): { value: string | null; invalid: boolean } {
  if (raw === undefined || raw === null || raw === "") {
    return { value: null, invalid: false };
  }
  const clean = String(raw).trim();
  if (!clean) return { value: null, invalid: false };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return { value: null, invalid: true };
  }
  const d = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== clean) {
    return { value: null, invalid: true };
  }
  return { value: clean, invalid: false };
}

export function validateRegistrationDocumentFile(file: File): string | null {
  if (!REGISTRATION_ALLOWED_DOCUMENT_MIMES.has(file.type)) {
    return "Supporting document must be a PDF, JPG, JPEG, or PNG file.";
  }
  if (file.size <= 0 || file.size > REGISTRATION_MAX_DOCUMENT_BYTES) {
    return "Supporting document size must be 10 MB or less.";
  }
  return null;
}

export function isValidRegistrationStoragePath(
  path: string,
  ownerUserId: string,
  profileId: string
): boolean {
  if (!path) return true;
  if (
    path.includes("..") ||
    path.includes("\\") ||
    path.includes("\0") ||
    path.startsWith("/") ||
    path.includes("//")
  ) {
    return false;
  }
  const expectedPrefix = `${ownerUserId}/${profileId}/verification/`;
  if (!path.startsWith(expectedPrefix)) {
    return false;
  }
  const filePart = path.slice(expectedPrefix.length);
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/.test(filePart);
}

export function validateAndNormalizeBrandRegistrations(params: {
  items: BrandRegistrationInput[];
  ownerUserId?: string;
  profileId?: string;
}): {
  ok: boolean;
  items: NormalizedBrandRegistrationInput[];
  fieldErrors: Record<string, string>;
  errors: string[];
} {
  const fieldErrors: Record<string, string> = {};
  const errors: string[] = [];
  const normalized: NormalizedBrandRegistrationInput[] = [];

  const seenMainTypes = new Set<string>();
  const seenAdditionalKeys = new Set<string>();

  params.items.forEach((raw, idx) => {
    const keyPrefix =
      raw.registration_group === "main"
        ? `main:${raw.registration_type}`
        : `additional:${idx}`;

    const group = raw.registration_group;
    if (group !== "main" && group !== "additional") {
      errors.push("Invalid registration group.");
      return;
    }

    const type = String(raw.registration_type ?? "").trim() as BrandRegistrationType;
    if (group === "main" && !MAIN_REGISTRATION_TYPE_SET.has(type)) {
      errors.push(`Unsupported main registration type: ${type}`);
      return;
    }
    if (group === "additional" && !ADDITIONAL_REGISTRATION_TYPE_SET.has(type)) {
      errors.push(`Unsupported additional registration type: ${type}`);
      return;
    }

    const rawNumInput = typeof raw.registration_number === "string" ? raw.registration_number : "";
    const number = sanitizeRegistrationText(rawNumInput, 120);
    const hasYearInput =
      raw.registration_year !== undefined &&
      raw.registration_year !== null &&
      String(raw.registration_year).trim() !== "";

    // Main registrations are optional: skip completely blank main slots
    if (group === "main" && !number && !hasYearInput && !raw.supporting_document_path) {
      if (rawNumInput.length > 0 && rawNumInput.trim().length === 0) {
        const msg = `${getMainRegistrationLabel(type as BrandMainRegistrationType)} number cannot contain only whitespace.`;
        fieldErrors[`${keyPrefix}:number`] = msg;
        errors.push(msg);
      }
      return;
    }

    if (!number) {
      const label =
        group === "main"
          ? getMainRegistrationLabel(type as BrandMainRegistrationType)
          : sanitizeRegistrationText(raw.registration_name, 160) ||
            getAdditionalRegistrationOption(type as BrandAdditionalRegistrationType).label;
      const msg =
        rawNumInput.length > 0 && rawNumInput.trim().length === 0
          ? `${label}: Registration number cannot contain only whitespace.`
          : `${label}: Registration number is required.`;
      fieldErrors[`${keyPrefix}:number`] = msg;
      errors.push(msg);
      return;
    }

    let resolvedName = "";
    if (group === "main") {
      resolvedName = getMainRegistrationLabel(type as BrandMainRegistrationType);
      if (seenMainTypes.has(type)) {
        const msg = `Duplicate ${resolvedName} entry is not allowed.`;
        fieldErrors[`${keyPrefix}:number`] = msg;
        errors.push(msg);
        return;
      }
      seenMainTypes.add(type);
    } else if (type === "other") {
      resolvedName = sanitizeRegistrationText(raw.registration_name, 160);
      if (resolvedName.length < 2) {
        const msg = "Custom Registration Name is required for Other Industry Registrations.";
        fieldErrors[`${keyPrefix}:name`] = msg;
        errors.push(msg);
        return;
      }
    } else {
      const customOrPreset = sanitizeRegistrationText(raw.registration_name, 160);
      resolvedName =
        customOrPreset || getAdditionalRegistrationOption(type as BrandAdditionalRegistrationType).label;
      if (resolvedName.length < 2) {
        const msg = "Registration / Certification Name cannot be empty.";
        fieldErrors[`${keyPrefix}:name`] = msg;
        errors.push(msg);
        return;
      }
    }

    let parsedYear: number | null = null;
    if (hasYearInput) {
      const numYear = Number(String(raw.registration_year).trim());
      if (
        !Number.isInteger(numYear) ||
        numYear < MIN_REGISTRATION_YEAR ||
        numYear > MAX_REGISTRATION_YEAR
      ) {
        const msg = `${resolvedName}: Registration year must be between ${MIN_REGISTRATION_YEAR} and ${MAX_REGISTRATION_YEAR}.`;
        fieldErrors[`${keyPrefix}:year`] = msg;
        errors.push(msg);
        return;
      }
      parsedYear = numYear;
    }

    const fromRes = parseIsoDateOrNull(raw.valid_from);
    if (fromRes.invalid) {
      const msg = `${resolvedName}: Valid From date must be YYYY-MM-DD.`;
      fieldErrors[`${keyPrefix}:valid_from`] = msg;
      errors.push(msg);
      return;
    }
    const untilRes = parseIsoDateOrNull(raw.valid_until);
    if (untilRes.invalid) {
      const msg = `${resolvedName}: Valid Until date must be YYYY-MM-DD.`;
      fieldErrors[`${keyPrefix}:valid_until`] = msg;
      errors.push(msg);
      return;
    }
    if (fromRes.value && untilRes.value && untilRes.value < fromRes.value) {
      const msg = `${resolvedName}: Expiry / Valid Until date cannot precede Valid From date.`;
      fieldErrors[`${keyPrefix}:valid_until`] = msg;
      errors.push(msg);
      return;
    }

    const docPath = sanitizeRegistrationText(raw.supporting_document_path ?? "", 400);
    const docName = sanitizeRegistrationText(raw.supporting_document_name ?? "", 220);
    const docMime = sanitizeRegistrationText(raw.supporting_document_mime ?? "", 80);
    const docSize = Math.max(0, Number(raw.supporting_document_size_bytes ?? 0) || 0);

    if (docPath) {
      if (
        params.ownerUserId &&
        params.profileId &&
        !isValidRegistrationStoragePath(docPath, params.ownerUserId, params.profileId)
      ) {
        const msg = `${resolvedName}: Invalid supporting document path.`;
        fieldErrors[`${keyPrefix}:document`] = msg;
        errors.push(msg);
        return;
      }
      if (docMime && !REGISTRATION_ALLOWED_DOCUMENT_MIMES.has(docMime)) {
        const msg = `${resolvedName}: Supporting document must be PDF, JPG, JPEG, or PNG.`;
        fieldErrors[`${keyPrefix}:document`] = msg;
        errors.push(msg);
        return;
      }
      if (docSize > REGISTRATION_MAX_DOCUMENT_BYTES) {
        const msg = `${resolvedName}: Supporting document must be 10 MB or less.`;
        fieldErrors[`${keyPrefix}:document`] = msg;
        errors.push(msg);
        return;
      }
    }

    if (group === "additional") {
      const dedupKey = `${type}::${resolvedName.toLowerCase()}::${number.toLowerCase()}`;
      if (seenAdditionalKeys.has(dedupKey)) {
        const msg = `Duplicate registration entry (${resolvedName} — ${number}).`;
        fieldErrors[`${keyPrefix}:number`] = msg;
        errors.push(msg);
        return;
      }
      seenAdditionalKeys.add(dedupKey);
    }

    normalized.push({
      ...(raw.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.id)
        ? { id: raw.id }
        : {}),
      registration_group: group,
      registration_type: type,
      registration_name: resolvedName,
      registration_number: number,
      registration_year: parsedYear,
      issuing_authority:
        group === "additional"
          ? sanitizeRegistrationText(raw.issuing_authority ?? "", 180)
          : "",
      valid_from: group === "additional" ? fromRes.value : null,
      valid_until: group === "additional" ? untilRes.value : null,
      supporting_document_bucket: "verification-documents",
      supporting_document_path: docPath,
      supporting_document_name: docPath ? docName || "supporting-document" : "",
      supporting_document_mime: docPath ? docMime : "",
      supporting_document_size_bytes: docPath ? docSize : 0,
      additional_information:
        group === "additional"
          ? sanitizeRegistrationText(raw.additional_information ?? "", 1200)
          : "",
      sort_order: normalized.length,
    });
  });

  return {
    ok: errors.length === 0,
    items: normalized,
    fieldErrors,
    errors,
  };
}

export function toPublicBrandRegistration(
  row: BrandRegistrationRecord | PublicBrandRegistration
): PublicBrandRegistration {
  return {
    id: row.id,
    registration_group: row.registration_group,
    registration_type: row.registration_type,
    registration_name: row.registration_name,
    registration_number: row.registration_number,
    registration_year: row.registration_year ?? null,
    issuing_authority: row.issuing_authority ?? "",
    valid_from: row.valid_from ?? null,
    valid_until: row.valid_until ?? null,
    additional_information: row.additional_information ?? "",
    verification_status: row.verification_status === "verified" ? "verified" : "pending",
    verified_at: row.verification_status === "verified" ? row.verified_at ?? null : null,
    sort_order: row.sort_order ?? 0,
  };
}
