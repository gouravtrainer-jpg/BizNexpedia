import {
  getDistricts,
  getStates,
  type District,
  type State,
} from "india-location-kit";
import { MAJOR_INDIAN_CITIES } from "@/lib/india/constants";

export type { District, State };

export const DEFAULT_COUNTRY = "India";

export const SUPPORTED_COUNTRIES = [
  "India",
  "United States",
  "United Kingdom",
  "United Arab Emirates",
  "Singapore",
  "Australia",
  "Canada",
  "Germany",
  "Japan",
] as const;

const STATE_NAME_ALIASES: Record<string, string> = {
  orissa: "Odisha",
  pondicherry: "Puducherry",
  "nct of delhi": "Delhi",
  "new delhi": "Delhi",
  "dadra and nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
  "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
  "jammu & kashmir": "Jammu and Kashmir",
  "andaman & nicobar islands": "Andaman and Nicobar Islands",
  uttaranchal: "Uttarakhand",
};

export function normalizeLocationText(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function isIndiaCountry(country: string | null | undefined): boolean {
  const normalized = normalizeLocationText(country ?? "").toLowerCase();
  return normalized === "" || normalized === "india" || normalized === "in";
}

/**
 * Returns all 28 Indian States and 8 Union Territories (36 total),
 * optionally filtered by search query.
 */
export function getIndiaStatesAndUts(query?: string): State[] {
  const all = getStates();
  const q = normalizeLocationText(query ?? "").toLowerCase();
  if (!q) return all;
  return all.filter(
    (item) =>
      item.name.toLowerCase().includes(q) ||
      item.code.toLowerCase() === q
  );
}

/**
 * Finds the canonical Indian State or UT record from either its full name,
 * 2-letter code, or common historic alias.
 */
export function findIndiaState(stateInput?: string | null): State | null {
  const normalized = normalizeLocationText(stateInput ?? "");
  if (!normalized) return null;

  const lower = normalized.toLowerCase();
  const mappedName = STATE_NAME_ALIASES[lower];
  const targetLower = (mappedName ?? normalized).toLowerCase();

  const all = getStates();
  const exact = all.find(
    (item) =>
      item.name.toLowerCase() === targetLower ||
      item.code.toLowerCase() === lower
  );
  if (exact) return exact;

  return (
    all.find((item) => item.name.toLowerCase().includes(targetLower)) ?? null
  );
}

/**
 * Returns districts strictly belonging to the selected Indian State or UT,
 * optionally filtered by search query. Returns [] if no valid Indian state matches.
 */
export function getIndiaDistrictsForState(
  stateInput?: string | null,
  query?: string
): District[] {
  const state = findIndiaState(stateInput);
  if (!state) return [];

  const districts = getDistricts(state.code);
  const q = normalizeLocationText(query ?? "").toLowerCase();
  if (!q) return districts;

  return districts.filter((d) => d.name.toLowerCase().includes(q));
}

/**
 * Provides immediate isomorphic city suggestions on the client from official
 * India state/district headquarters and major cities before or alongside
 * live `/api/locations` city results.
 */
export function getIndiaCitySeedOptions(
  stateInput?: string | null,
  districtInput?: string | null
): string[] {
  const state = findIndiaState(stateInput);
  if (!state) return [];

  const cleanDistrict = normalizeLocationText(districtInput ?? "");
  const ordered = new Map<string, string>();

  const pushUnique = (label: string) => {
    const normalized = normalizeLocationText(label);
    if (!normalized) return;
    const key = normalized.toLowerCase();
    if (!ordered.has(key)) {
      ordered.set(key, normalized);
    }
  };

  if (cleanDistrict) {
    if (
      cleanDistrict.toLowerCase() === "mumbai city" ||
      cleanDistrict.toLowerCase() === "mumbai suburban"
    ) {
      pushUnique("Mumbai");
    }
    const stripped = cleanDistrict
      .replace(
        /\s+(Urban|Rural|City|Suburban|North|South|East|West|Central|Metropolitan)$/i,
        ""
      )
      .trim();
    if (stripped) pushUnique(stripped);
    pushUnique(cleanDistrict);
    return Array.from(ordered.values());
  }

  for (const mc of MAJOR_INDIAN_CITIES) {
    if (mc.state.toLowerCase() === state.name.toLowerCase()) {
      pushUnique(mc.city);
    }
  }

  for (const d of getDistricts(state.code)) {
    const stripped = d.name
      .replace(
        /\s+(Urban|Rural|City|Suburban|North|South|East|West|Central|Metropolitan)$/i,
        ""
      )
      .trim();
    if (stripped) pushUnique(stripped);
    pushUnique(d.name);
  }

  return Array.from(ordered.values());
}
