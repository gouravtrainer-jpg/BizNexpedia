import type { AppRole } from "@/types/database";

const DEFAULT_PRODUCTION_APP_URL = "https://biznexpedia.com";

function isAllowedOriginHost(hostWithOptionalPort: string, fallbackHost: string): boolean {
  const hostname = hostWithOptionalPort.split(":")[0]?.toLowerCase() ?? "";
  if (!hostname || hostname === "0.0.0.0") return false;

  const allowed = new Set<string>(["localhost", "127.0.0.1", "biznexpedia.com", "www.biznexpedia.com"]);
  if (fallbackHost) {
    const cleanFallback = fallbackHost.split(":")[0]?.toLowerCase() ?? "";
    if (cleanFallback && cleanFallback !== "0.0.0.0") {
      allowed.add(cleanFallback);
    }
  }
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredUrl) {
    try {
      const configuredHost = new URL(configuredUrl).hostname.toLowerCase();
      if (configuredHost) {
        allowed.add(configuredHost);
        if (!configuredHost.startsWith("www.") && configuredHost.includes(".")) {
          allowed.add(`www.${configuredHost}`);
        }
      }
    } catch {
      // Ignore invalid env URL
    }
  }

  return allowed.has(hostname);
}

/**
 * Resolves the canonical public origin for redirects and auth email links,
 * preventing spoofed X-Forwarded-Host injection and 0.0.0.0 proxy leaks.
 */
export function resolveSafeAppOrigin(request: Request): string {
  const rawOrigin = new URL(request.url).origin;
  const fallbackUrl = new URL(rawOrigin);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

  if (forwardedHost && isAllowedOriginHost(forwardedHost, fallbackUrl.host)) {
    const proto = forwardedProto === "http" ? "http" : "https";
    return `${proto}://${forwardedHost}`;
  }

  if (
    rawOrigin.includes("0.0.0.0") ||
    fallbackUrl.hostname === "localhost" ||
    fallbackUrl.hostname === "127.0.0.1"
  ) {
    const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
    if (configured) return configured;
    if (rawOrigin.includes("0.0.0.0")) return DEFAULT_PRODUCTION_APP_URL;
  }

  return rawOrigin;
}

/**
 * Ensures internal redirect paths never point off-origin or use protocol-relative bypasses.
 */
export function sanitizeAuthRedirectPath(
  raw?: string | null,
  fallback = "/dashboard"
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.startsWith("/\\")
  ) {
    return trimmed;
  }
  return fallback;
}

/**
 * Resolves the browser/app OAuth callback URL (/auth/callback) without hardcoding localhost
 * as a production URL. Uses runtime origin when available in the browser and falls back to
 * configured NEXT_PUBLIC_APP_URL / production URL.
 */
export function buildGoogleOAuthRedirectUrl(options?: {
  next?: string | null;
  runtimeOrigin?: string;
  appUrl?: string;
}): string {
  const configured =
    options?.appUrl?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    DEFAULT_PRODUCTION_APP_URL;

  const baseOrigin = (options?.runtimeOrigin?.trim() || configured).replace(/\/+$/, "");
  const safeNext = sanitizeAuthRedirectPath(options?.next, "/dashboard");
  return `${baseOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
}

/**
 * Maps OAuth callback query parameters or error messages to stable safe error codes
 * without leaking internal auth details or raw query strings.
 */
export function mapOAuthCallbackErrorKey(params: {
  error?: string | null;
  errorCode?: string | null;
  errorDescription?: string | null;
}): string {
  const combined = [params.error, params.errorCode, params.errorDescription]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (
    combined.includes("code verifier") ||
    combined.includes("bad_code_verifier") ||
    combined.includes("code challenge")
  ) {
    return "email_verified_sign_in";
  }

  if (
    combined.includes("otp_expired") ||
    combined.includes("email link") ||
    combined.includes("expired") ||
    combined.includes("session_expired") ||
    combined.includes("flow_state_not_found") ||
    combined.includes("invalid_grant")
  ) {
    return "session_expired";
  }

  if (
    combined.includes("access_denied") ||
    combined.includes("cancelled") ||
    combined.includes("canceled") ||
    combined.includes("user_denied")
  ) {
    return "google_cancelled";
  }

  if (
    combined.includes("unsupported provider") ||
    combined.includes("provider is not enabled") ||
    combined.includes("provider_disabled")
  ) {
    return "google_disabled";
  }

  if (
    combined.includes("missing_email") ||
    combined.includes("no_email") ||
    combined.includes("email not provided") ||
    combined.includes("email is required") ||
    combined.includes("unverified email")
  ) {
    return "google_missing_email";
  }

  if (
    combined.includes("identity_already_exists") ||
    combined.includes("email_exists") ||
    combined.includes("already_registered") ||
    combined.includes("already registered") ||
    combined.includes("conflict")
  ) {
    return "account_conflict";
  }

  return "auth_callback_failed";
}

/**
 * Converts safe auth query error codes into clear user-facing alerts.
 */
export function getAuthErrorDisplayMessage(errorKey?: string | null): string | null {
  switch (errorKey) {
    case "google_cancelled":
      return "Google sign-in was cancelled. You can try again or sign in with email and password.";
    case "google_disabled":
      return "Google sign-in is not yet enabled in the authentication server. Please sign in with email and password.";
    case "google_missing_email":
      return "Your Google account did not provide a verified email address required for BizNexpedia.";
    case "account_conflict":
      return "An account conflict occurred for this email. Please sign in with your original sign-in method first.";
    case "email_verified_sign_in":
      return "Your email verification link was processed, or was opened in a different browser/tab. Please sign in below with your email and password.";
    case "session_expired":
      return "Your verification link or sign-in code has already been used or has expired. If you already verified your email, sign in below with your email and password — otherwise request a new code.";
    case "auth_callback_failed":
      return "Verification or sign-in link expired or could not be completed. Please try again.";
    default:
      return null;
  }
}

/**
 * Maps client-side signInWithOAuth exceptions cleanly without exposing secrets or raw stack details.
 */
export function mapClientOAuthErrorMessage(err: unknown): string {
  const raw =
    err && typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message ?? "")
      : String(err ?? "");
  const lower = raw.toLowerCase();

  if (
    lower.includes("unsupported provider") ||
    lower.includes("provider is not enabled") ||
    lower.includes("provider_disabled")
  ) {
    return "Google sign-in is not currently enabled in Supabase Authentication. Please use email and password or enable the Google provider in Supabase.";
  }

  if (
    lower.includes("access_denied") ||
    lower.includes("cancel")
  ) {
    return "Google sign-in was cancelled.";
  }

  if (
    lower.includes("failed to fetch") ||
    lower.includes("network") ||
    lower.includes("load failed")
  ) {
    return "Network error connecting to Google authentication. Check your connection and try again.";
  }

  if (lower.includes("supabase environment variables")) {
    return "Authentication service configuration is incomplete. Please contact support.";
  }

  return "Unable to start Google authentication right now. Please try again.";
}

/**
 * Computes the post-authentication destination respecting explicit protected redirects
 * and defaulting admins/super_admins to /admin while contributors go to /dashboard.
 */
export function resolvePostAuthRedirectPath(params: {
  requestedNext?: string | null;
  roles: AppRole[];
}): string {
  const roles = params.roles ?? [];
  const isAdmin = roles.includes("admin") || roles.includes("super_admin");
  const isEditorialStaff = isAdmin || roles.includes("editor");

  const rawRequested = params.requestedNext?.trim() ?? "";
  const safeRequested = sanitizeAuthRedirectPath(rawRequested, "");

  if (safeRequested && safeRequested !== "/dashboard") {
    if (safeRequested.startsWith("/admin") && !isEditorialStaff) {
      return "/dashboard?error=unauthorized";
    }
    return safeRequested;
  }

  return isAdmin ? "/admin" : "/dashboard";
}
