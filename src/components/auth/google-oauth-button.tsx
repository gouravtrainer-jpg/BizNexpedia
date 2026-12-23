"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  buildGoogleOAuthRedirectUrl,
  mapClientOAuthErrorMessage,
} from "@/lib/auth/oauth";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/utils";
import { Button } from "@/components/ui/button";

function GoogleLogoIcon() {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.09.74-2.48 1.18-4.225 1.18-3.25 0-6.01-2.19-7-5.14H.98v3.13A11.99 11.99 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5 14.03a7.17 7.17 0 0 1 0-4.06V6.84H.98a11.99 11.99 0 0 0 0 10.32L5 14.03Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.83c1.8 0 3.41.62 4.685 1.83l3.51-3.51C18.075 1.19 15.295 0 12 0A11.99 11.99 0 0 0 .98 6.84l4.02 3.13c.99-2.95 3.75-5.14 7-5.14Z"
      />
    </svg>
  );
}

export function OrContinueWithDivider() {
  return (
    <div className="relative my-5 flex items-center" role="separator" aria-label="OR CONTINUE WITH">
      <div className="flex-grow border-t border-slate-200" />
      <span className="mx-3 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        OR CONTINUE WITH
      </span>
      <div className="flex-grow border-t border-slate-200" />
    </div>
  );
}

export function GoogleOAuthButton({
  redirectTo,
  disabled = false,
  onPendingChange,
  onError,
}: {
  redirectTo?: string;
  disabled?: boolean;
  onPendingChange?: (pending: boolean) => void;
  onError?: (message: string | null) => void;
}) {
  const [loading, setLoading] = useState(false);

  async function handleGoogleAuth() {
    if (loading || disabled) return;
    onError?.(null);

    if (!isSupabaseConfigured()) {
      onError?.("Authentication service is not configured. Please check environment settings.");
      return;
    }

    setLoading(true);
    onPendingChange?.(true);

    try {
      const supabase = createClient();
      const callbackUrl = buildGoogleOAuthRedirectUrl({
        next: redirectTo,
        runtimeOrigin:
          typeof window !== "undefined" ? window.location.origin : undefined,
      });

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl,
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (error) {
        onError?.(mapClientOAuthErrorMessage(error));
        setLoading(false);
        onPendingChange?.(false);
      }
    } catch (err) {
      onError?.(mapClientOAuthErrorMessage(err));
      setLoading(false);
      onPendingChange?.(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      disabled={loading || disabled}
      onClick={handleGoogleAuth}
      className="h-10 w-full border-slate-300 bg-white font-medium text-slate-800 shadow-xs transition hover:border-slate-400 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-royal-600 focus-visible:ring-offset-2"
    >
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin text-slate-600" />
          Connecting to Google...
        </>
      ) : (
        <>
          <GoogleLogoIcon />
          Continue with Google
        </>
      )}
    </Button>
  );
}
