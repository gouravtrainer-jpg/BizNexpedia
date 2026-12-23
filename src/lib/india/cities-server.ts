import { createRequire } from "module";
import type { PostOffice } from "india-pincode";
import { MAJOR_INDIAN_CITIES } from "@/lib/india/constants";
import {
  findIndiaState,
  getIndiaDistrictsForState,
  normalizeLocationText,
} from "@/lib/india/locations";

const nodeRequire = createRequire(import.meta.url);

type IndiaPincodeInstance = {
  getByDistrict: (
    district: string,
    options?: { limit?: number; page?: number }
  ) => {
    success: boolean;
    data: { data: PostOffice[]; total: number } | null;
  };
  getByState: (
    state: string,
    options?: { limit?: number; page?: number }
  ) => {
    success: boolean;
    data: { data: PostOffice[]; total: number } | null;
  };
  getDistrictsByState: (state: string) => {
    success: boolean;
    data: string[] | null;
  };
};

let cachedPinInstance: IndiaPincodeInstance | null = null;

function getPincodeLookup(): IndiaPincodeInstance {
  if (!cachedPinInstance) {
    const mod = nodeRequire("india-pincode") as {
      getIndiaPincode: () => IndiaPincodeInstance;
    };
    cachedPinInstance = mod.getIndiaPincode();
  }
  return cachedPinInstance;
}

const DISTRICT_TO_PINCODE_ALIASES: Record<string, string[]> = {
  ahilyanagar: ["Ahmadnagar", "Ahmednagar"],
  "chhatrapati sambhajinagar": ["Aurangabad"],
  dharashiv: ["Osmanabad"],
  "mumbai city": ["Mumbai"],
  "mumbai suburban": ["Mumbai", "Mumbai Suburban"],
  ahmedabad: ["Ahmadabad", "Ahmedabad"],
  mehsana: ["Mahesana", "Mehsana"],
  kutch: ["Kachchh", "Kutch"],
  banaskantha: ["Banas Kantha", "Banaskantha"],
  sabarkantha: ["Sabar Kantha", "Sabarkantha"],
  panchmahal: ["Panch Mahals", "Panchmahal"],
  dahod: ["Dohad", "Dahod"],
  prayagraj: ["Allahabad", "Prayagraj"],
  ayodhya: ["Faizabad", "Ayodhya"],
  gurugram: ["Gurgaon", "Gurugram"],
  narmadapuram: ["Hoshangabad", "Narmadapuram"],
  khandwa: ["East Nimar", "Khandwa"],
  khargone: ["West Nimar", "Khargone"],
  "east champaran": ["Purbi Champaran", "East Champaran"],
  "west champaran": ["Pashchim Champaran", "West Champaran"],
  "east singhbhum": ["Purbi Singhbhum", "East Singhbhum"],
  "west singhbhum": ["Pashchimi Singhbhum", "West Singhbhum"],
  "bengaluru urban": ["Bengaluru Urban", "Bengaluru", "Bangalore"],
  "bengaluru rural": ["Bengaluru Rural", "Bangalore Rural"],
  chikkaballapur: ["Chikkaballapur", "Chikballapur"],
  davanagere: ["Davanagere", "Davangere"],
  chamarajanagar: ["Chamarajanagar", "Chamrajnagar"],
  visakhapatnam: ["Visakhapatnam", "Vishakhapatnam"],
  "ysr kadapa": ["Y.S.R.", "Kadapa", "Cuddapah"],
  "sri potti sriramulu nellore": ["Spsr Nellore", "Nellore"],
  angul: ["Anugul", "Angul"],
  kamrup: ["Kamrup", "Kamrup Metropolitan"],
  "kamrup metropolitan": ["Kamrup", "Kamrup Metropolitan"],
  kaimur: ["Kaimur (Bhabua)", "Kaimur"],
  sahibganj: ["Sahibganj", "Sahebganj"],
  "seraikela kharsawan": ["Saraikela-kharsawan", "Seraikela Kharsawan"],
};

const MUNICIPAL_CITY_SYNONYMS: Record<string, string[]> = {
  kamthi: ["Kamptee"],
  kalmeshwar: ["Kalameshwar"],
  ahmadabad: ["Ahmedabad"],
  ahmadnagar: ["Ahilyanagar", "Ahmednagar"],
  aurangabad: ["Chhatrapati Sambhajinagar"],
  osmanabad: ["Dharashiv"],
  bengaluru: ["Bengaluru", "Bangalore"],
  "new delhi": ["New Delhi", "Delhi"],
};

const NOISE_AREA_PATTERN =
  /^(sector|block|phase|plot|ward|gali|lane|road|market|bazar|bazaar|chowk|colony|nagar nigam|camp|court|factory|industrial estate|sub office|head office)\b/i;

function cleanLocalityLabel(raw: string, districtLower: string): string {
  const cleaned = raw
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+(?:S\.?O\.?|B\.?O\.?|H\.?O\.?|P\.?O\.?|G\.?P\.?O\.?)$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  if (cleaned.toLowerCase() === districtLower) return cleaned;
  return cleaned;
}

function resolveStateNamesForPincode(canonicalState: string): string[] {
  const lower = canonicalState.toLowerCase();
  if (lower === "dadra and nagar haveli and daman and diu") {
    return ["Dadra and Nagar Haveli", "Daman and Diu", canonicalState];
  }
  if (lower === "andaman and nicobar islands") {
    return ["Andaman & Nicobar Islands", canonicalState];
  }
  if (lower === "jammu and kashmir") {
    return ["Jammu & Kashmir", canonicalState];
  }
  if (lower === "delhi") {
    return ["Delhi", "NCT OF DELHI"];
  }
  return [canonicalState];
}

function stripGenericDistrictSuffix(districtName: string): string {
  return districtName
    .replace(/\s+(Urban|Rural|City|Suburban|North|South|East|West|Central|Metropolitan)$/i, "")
    .trim();
}

/**
 * Retrieves filtered cities, towns, and localities for an Indian State and optional District
 * using `india-location-kit` + `india-pincode` (backed by India Post records).
 *
 * When `district` is omitted, returns cities and towns across the selected State / UT
 * so district selection is helpful but never mandatory for choosing a city.
 */
export function getIndiaCitiesForDistrict(params: {
  state?: string | null;
  district?: string | null;
  query?: string;
  limit?: number;
}): string[] {
  const stateInput = normalizeLocationText(params.state ?? "");
  const districtInput = normalizeLocationText(params.district ?? "");
  const queryLower = normalizeLocationText(params.query ?? "").toLowerCase();
  const limit = Math.min(Math.max(params.limit ?? 400, 1), 500);

  if (!stateInput && !districtInput) {
    return [];
  }

  const matchedState = findIndiaState(stateInput);
  const canonicalStateName = matchedState?.name ?? stateInput;
  const stateVariants = resolveStateNamesForPincode(canonicalStateName);
  const acceptedStatesLower = new Set(stateVariants.map((s) => s.toLowerCase()));

  const lookup = getPincodeLookup();
  const matchedRecords: PostOffice[] = [];

  if (districtInput) {
    const candidateDistrictQueries: string[] = [];
    const lowerD = districtInput.toLowerCase();
    candidateDistrictQueries.push(districtInput);
    for (const alias of DISTRICT_TO_PINCODE_ALIASES[lowerD] ?? []) {
      candidateDistrictQueries.push(alias);
    }
    const stripped = stripGenericDistrictSuffix(districtInput);
    if (stripped && stripped.toLowerCase() !== lowerD) {
      candidateDistrictQueries.push(stripped);
    }

    const seenDistrictQueries = new Set<string>();

    for (const dq of candidateDistrictQueries) {
      const key = dq.toLowerCase();
      if (seenDistrictQueries.has(key)) continue;
      seenDistrictQueries.add(key);

      const res = lookup.getByDistrict(dq, { limit: 2000 });
      if (res.success && res.data?.data?.length) {
        for (const po of res.data.data) {
          if (
            acceptedStatesLower.size === 0 ||
            acceptedStatesLower.has(po.state.trim().toLowerCase())
          ) {
            matchedRecords.push(po);
          }
        }
        if (matchedRecords.length > 0) break;
      }
    }

    // Fallback fuzzy scan across the state's district list in india-pincode if exact/alias missed
    if (matchedRecords.length === 0 && matchedState) {
      const firstWord = lowerD.split(/[\s-]+/)[0] ?? "";
      for (const stateVariant of stateVariants) {
        const stateDistRes = lookup.getDistrictsByState(stateVariant);
        if (stateDistRes.success && stateDistRes.data) {
          const fuzzyDist = stateDistRes.data.find((d) => {
            const dl = d.toLowerCase();
            return (
              dl === lowerD ||
              (firstWord.length >= 4 && dl.includes(firstWord))
            );
          });
          if (fuzzyDist) {
            const res = lookup.getByDistrict(fuzzyDist, { limit: 2000 });
            if (res.success && res.data?.data?.length) {
              matchedRecords.push(...res.data.data);
              break;
            }
          }
        }
      }
    }
  } else if (canonicalStateName) {
    // No district selected: fetch state-level cities/towns so District is never mandatory
    const perStateLimit = queryLower ? 15000 : 1200;
    for (const stateVariant of stateVariants) {
      const res = lookup.getByState(stateVariant, { limit: perStateLimit });
      if (res.success && res.data?.data?.length) {
        matchedRecords.push(...res.data.data);
      }
    }
  }

  const prioritized = new Map<string, { label: string; score: number }>();

  const addCandidate = (rawLabel: string, score: number) => {
    const label = normalizeLocationText(rawLabel);
    if (!label || label.length < 2) return;
    const key = label.toLowerCase();
    const prev = prioritized.get(key);
    if (!prev || score > prev.score) {
      prioritized.set(key, { label, score });
    }
  };

  if (districtInput) {
    const stripped = stripGenericDistrictSuffix(districtInput);
    addCandidate(
      districtInput === "Mumbai Suburban" || districtInput === "Mumbai City"
        ? "Mumbai"
        : districtInput,
      125
    );
    if (stripped && stripped.toLowerCase() !== districtInput.toLowerCase()) {
      addCandidate(stripped, 120);
    }
  } else if (canonicalStateName) {
    // Seed major cities and district headquarters for state-wide selection
    for (const mc of MAJOR_INDIAN_CITIES) {
      if (mc.state.toLowerCase() === canonicalStateName.toLowerCase()) {
        addCandidate(mc.city, 130);
      }
    }
    for (const dist of getIndiaDistrictsForState(canonicalStateName)) {
      const baseName = stripGenericDistrictSuffix(dist.name);
      if (baseName) {
        addCandidate(baseName, 115);
      }
      if (dist.name.toLowerCase() !== baseName.toLowerCase()) {
        addCandidate(dist.name, 108);
      }
    }
  }

  const districtLower = districtInput.toLowerCase();

  for (const po of matchedRecords) {
    const baseClean = cleanLocalityLabel(po.area, districtLower);
    if (!baseClean || NOISE_AREA_PATTERN.test(baseClean)) continue;

    // When scanning an entire state without a query, focus on major PO/HO/GPO/SO towns
    if (!districtInput && !queryLower && po.officeType === "BO") {
      continue;
    }

    const officeScore =
      po.officeType === "GPO" || po.officeType === "HO"
        ? 95
        : po.officeType === "PO"
        ? 90
        : po.officeType === "SO"
        ? 75
        : 55;

    addCandidate(baseClean, officeScore);

    const synonyms = MUNICIPAL_CITY_SYNONYMS[baseClean.toLowerCase()];
    if (synonyms) {
      for (const syn of synonyms) {
        addCandidate(syn, officeScore + 10);
      }
    }
  }

  let items = Array.from(prioritized.values())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.label.localeCompare(b.label, "en-IN");
    })
    .map((entry) => entry.label);

  if (queryLower) {
    const starts: string[] = [];
    const contains: string[] = [];
    for (const item of items) {
      const lower = item.toLowerCase();
      if (lower.startsWith(queryLower)) {
        starts.push(item);
      } else if (lower.includes(queryLower)) {
        contains.push(item);
      }
    }
    items = [...starts, ...contains];
  }

  return items.slice(0, limit);
}

export const getIndiaCitiesForLocation = getIndiaCitiesForDistrict;
