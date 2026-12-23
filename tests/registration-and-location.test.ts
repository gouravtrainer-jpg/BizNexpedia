import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const { mockCheckRateLimit } = vi.hoisted(() => ({
  mockCheckRateLimit: vi.fn(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

import { GET as locationsGet } from "@/app/api/locations/route";
import RegisterPage from "@/app/auth/register/page";
import { DynamicProfileEditor } from "@/components/forms/dynamic-profile-editor";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import { getIndiaCitiesForDistrict } from "@/lib/india/cities-server";
import {
  getIndiaCitySeedOptions,
  getIndiaDistrictsForState,
  getIndiaStatesAndUts,
  isIndiaCountry,
} from "@/lib/india/locations";
import { profileUpsertSchema, registerFormSchema, registerSchema } from "@/lib/validation/schemas";
import type { Category } from "@/types/database";

const REQUIRED_28_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

const REQUIRED_8_UTS = [
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
];

describe("Contributor Confirm Password & India Location Selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 119, retryAfterSeconds: 60 });
  });

  it("validates matching and mismatching passwords on registerFormSchema while keeping registerSchema free of confirmPassword", () => {
    const matching = registerFormSchema.safeParse({
      fullName: "Vaibhav Gadhave",
      email: "vaibhav@example.in",
      password: "Password123",
      confirmPassword: "Password123",
      phoneCountryCode: "+91",
      phoneNumber: "",
      accountType: "individual",
    });
    expect(matching.success).toBe(true);

    const mismatch = registerFormSchema.safeParse({
      fullName: "Vaibhav Gadhave",
      email: "vaibhav@example.in",
      password: "Password123",
      confirmPassword: "Password999",
    });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) {
      const confirmIssue = mismatch.error.issues.find(
        (i) => i.path[0] === "confirmPassword"
      );
      expect(confirmIssue?.message).toBe("Passwords do not match.");
    }

    const weakPassword = registerFormSchema.safeParse({
      fullName: "Vaibhav Gadhave",
      email: "vaibhav@example.in",
      password: "weak",
      confirmPassword: "weak",
    });
    expect(weakPassword.success).toBe(false);

    // Server registerSchema does not require confirmPassword & ignores extra keys
    const apiParsed = registerSchema.safeParse({
      fullName: "Vaibhav Gadhave",
      email: "vaibhav@example.in",
      password: "Password123",
    });
    expect(apiParsed.success).toBe(true);
    if (apiParsed.success) {
      expect("confirmPassword" in apiParsed.data).toBe(false);
    }
  });

  it("renders Confirm Password with show/hide toggles alongside preserved Google OAuth on /auth/register", () => {
    const html = renderToStaticMarkup(React.createElement(RegisterPage));
    expect(html).toContain("Confirm Password");
    expect(html).toContain("Show password");
    expect(html).toContain("Show confirm password");
    expect(html).toContain("OR CONTINUE WITH");
    expect(html).toContain("Continue with Google");
  });

  it("provides all 28 Indian States and 8 Union Territories (36 total) and state-scoped Districts", () => {
    const allStatesAndUts = getIndiaStatesAndUts();
    expect(allStatesAndUts).toHaveLength(36);

    const names = new Set(allStatesAndUts.map((s) => s.name));
    for (const st of REQUIRED_28_STATES) {
      expect(names.has(st)).toBe(true);
    }
    for (const ut of REQUIRED_8_UTS) {
      expect(names.has(ut)).toBe(true);
    }

    const mhDistricts = getIndiaDistrictsForState("Maharashtra").map((d) => d.name);
    expect(mhDistricts).toContain("Nagpur");
    expect(mhDistricts).toContain("Pune");
    expect(mhDistricts).not.toContain("New Delhi");
    expect(mhDistricts).not.toContain("Jaipur");

    const dlDistricts = getIndiaDistrictsForState("Delhi").map((d) => d.name);
    expect(dlDistricts).toContain("New Delhi");
    expect(dlDistricts).not.toContain("Nagpur");

    expect(isIndiaCountry("India")).toBe(true);
    expect(isIndiaCountry("United States")).toBe(false);
  });

  it("filters Indian cities/towns accurately by State + District and serves /api/locations cleanly", async () => {
    const nagpurCities = getIndiaCitiesForDistrict({
      state: "Maharashtra",
      district: "Nagpur",
    });
    expect(nagpurCities).toContain("Nagpur");
    expect(nagpurCities.some((c) => c.toLowerCase().includes("umred"))).toBe(true);
    expect(nagpurCities.some((c) => c.toLowerCase().includes("kalmeshwar"))).toBe(true);
    expect(nagpurCities.some((c) => c.toLowerCase().includes("kamptee"))).toBe(true);

    const puneCities = getIndiaCitiesForDistrict({
      state: "Maharashtra",
      district: "Pune",
      limit: 50,
    });
    expect(puneCities).toContain("Pune");

    const newDelhiCities = getIndiaCitiesForDistrict({
      state: "Delhi",
      district: "New Delhi",
      limit: 50,
    });
    expect(newDelhiCities).toContain("New Delhi");

    // API endpoints: districts & cities & international behavior
    const distRes = await locationsGet(
      new Request("http://localhost/api/locations?type=districts&country=India&state=Maharashtra")
    );
    expect(distRes.status).toBe(200);
    const distJson = (await distRes.json()) as { items: string[] };
    expect(distJson.items).toContain("Nagpur");

    const cityRes = await locationsGet(
      new Request(
        "http://localhost/api/locations?type=cities&country=India&state=Maharashtra&district=Nagpur&q=Umred"
      )
    );
    expect(cityRes.status).toBe(200);
    const cityJson = (await cityRes.json()) as { items: string[] };
    expect(cityJson.items.some((c) => c.toLowerCase().includes("umred"))).toBe(true);

    // State selected WITHOUT choosing a district -> cities still appear cleanly across all 36 States/UTs
    const mhStateSeeds = getIndiaCitySeedOptions("Maharashtra", "");
    expect(mhStateSeeds).toContain("Mumbai");
    expect(mhStateSeeds).toContain("Pune");
    expect(mhStateSeeds).toContain("Nagpur");

    const mhStateCities = getIndiaCitiesForDistrict({
      state: "Maharashtra",
      district: "",
    });
    expect(mhStateCities).toContain("Mumbai");
    expect(mhStateCities).toContain("Pune");
    expect(mhStateCities).toContain("Nagpur");
    expect(mhStateCities).toContain("Nashik");

    const mhNoDistRes = await locationsGet(
      new Request("http://localhost/api/locations?type=cities&country=India&state=Maharashtra")
    );
    expect(mhNoDistRes.status).toBe(200);
    const mhNoDistJson = (await mhNoDistRes.json()) as { items: string[] };
    expect(mhNoDistJson.items.length).toBeGreaterThan(20);
    expect(mhNoDistJson.items).toContain("Nagpur");
    expect(mhNoDistJson.items).toContain("Pune");

    // Searching across Maharashtra without selecting district still locates municipal towns like Kamptee
    const mhKampteeNoDist = getIndiaCitiesForDistrict({
      state: "Maharashtra",
      district: "",
      query: "Kamptee",
    });
    expect(mhKampteeNoDist).toContain("Kamptee");

    // Verify all 36 States and UTs return city suggestions even when District is empty
    for (const st of getIndiaStatesAndUts()) {
      const stateCities = getIndiaCitiesForDistrict({ state: st.name, limit: 20 });
      expect(stateCities.length).toBeGreaterThan(0);
    }

    // Non-India country must not return Indian districts
    const intlRes = await locationsGet(
      new Request(
        "http://localhost/api/locations?type=districts&country=United+States&state=California"
      )
    );
    expect(intlRes.status).toBe(200);
    const intlJson = (await intlRes.json()) as { items: string[]; international?: boolean };
    expect(intlJson.items).toEqual([]);
    expect(intlJson.international).toBe(true);
  });

  it("supports manual-entry India & international locations in profileUpsertSchema and renders location comboboxes cleanly", () => {
    const manualIndia = profileUpsertSchema.safeParse({
      categoryId: "11111111-1111-4111-8111-111111111111",
      displayName: "Vidarbha Custom Cooperative",
      country: "India",
      state: "Maharashtra",
      district: "Custom Tehsil District",
      city: "My Small Village Town",
      pinCode: "440001",
    });
    expect(manualIndia.success).toBe(true);

    const intlManual = profileUpsertSchema.safeParse({
      categoryId: "11111111-1111-4111-8111-111111111111",
      displayName: "Global Partner LLC",
      country: "United States",
      state: "California",
      district: "Santa Clara County",
      city: "San Jose",
      pinCode: "95113",
    });
    expect(intlManual.success).toBe(true);

    const comboboxHtml = renderToStaticMarkup(
      React.createElement(SearchableCombobox, {
        id: "test-city",
        value: "Nagpur",
        onChange: () => undefined,
        options: ["Nagpur", "Kamptee", "Umred"],
      })
    );
    expect(comboboxHtml).toContain('role="combobox"');
    expect(comboboxHtml).toContain('value="Nagpur"');

    const mockCat: Category = {
      id: "11111111-1111-4111-8111-111111111111",
      slug: "business",
      name: "Businesses",
      singular_name: "Business",
      description: "Businesses",
      icon: "Building2",
      id_prefix: "BIZ",
      is_paid_required: true,
      default_plan_amount_paise: 49900,
      validity_days: 365,
      sort_order: 2,
      is_active: true,
    };

    const editorHtml = renderToStaticMarkup(
      React.createElement(DynamicProfileEditor, {
        categories: [mockCat],
        categoryFields: [],
        initialProfile: {
          id: "22222222-2222-4222-8222-222222222222",
          biznex_id: "BNP-BIZ-2026-001001",
          slug: "vidarbha-enterprise",
          owner_user_id: "owner-1",
          category_id: mockCat.id,
          display_name: "Vidarbha Enterprise",
          tagline: "Manufacturing in Nagpur",
          overview: "Overview text",
          description: "",
          primary_industry_or_role: "Manufacturing",
          established_year: 2020,
          address_line1: "Plot 10",
          address_line2: "Hingna MIDC",
          city: "Nagpur",
          district: "Nagpur",
          state: "Maharashtra",
          pin_code: "440016",
          country: "India",
          public_email: "",
          public_phone_country_code: "+91",
          public_phone: "",
          website_url: "",
          social_links: {},
          logo_url: "",
          cover_url: "",
          editorial_status: "draft",
          publication_status: "unpublished",
          payment_status: "not_required",
          verification_status: "not_requested",
          subscription_status: "not_applicable",
          is_featured: false,
          featured_rank: null,
          published_at: null,
          published_by: null,
          rejected_reason: null,
          suspended_reason: null,
          view_count: 0,
          contact_click_count: 0,
          seo_title: "",
          seo_description: "",
          deleted_at: null,
          created_at: "2026-12-20T00:00:00Z",
          updated_at: "2026-12-20T00:00:00Z",
        },
        initialSections: [],
        initialMedia: [],
      })
    );
    expect(editorHtml).toContain("4. Location &amp; Public Contact");
    expect(editorHtml).toContain("Select a location or enter it manually.");
    expect(editorHtml).toContain('value="Maharashtra"');
    expect(editorHtml).toContain('value="Nagpur"');
  });
});
