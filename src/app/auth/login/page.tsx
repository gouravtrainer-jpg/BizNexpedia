"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Lock, Mail, AlertCircle } from "lucide-react";
import {
  getAuthErrorDisplayMessage,
  mapOAuthCallbackErrorKey,
  sanitizeAuthRedirectPath,
} from "@/lib/auth/oauth";
import { loginSchema } from "@/lib/validation/schemas";
import {
  GoogleOAuthButton,
  OrContinueWithDivider,
} from "@/components/auth/google-oauth-button";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import type { z } from "zod";

type LoginValues = z.infer<typeof loginSchema>;

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect");
  const safeExplicitRedirect = sanitizeAuthRedirectPath(rawRedirect, "");
  const urlError = searchParams.get("error");
  const [serverError, setServerError] = useState<string | null>(
    getAuthErrorDisplayMessage(urlError)
  );
  const [oauthPending, setOauthPending] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.location.hash) return;
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const hashError = hashParams.get("error");
    const hashCode = hashParams.get("error_code");
    const hashDesc = hashParams.get("error_description");
    if (hashError || hashCode || hashDesc) {
      const mappedKey = mapOAuthCallbackErrorKey({
        error: hashError,
        errorCode: hashCode,
        errorDescription: hashDesc,
      });
      const msg = getAuthErrorDisplayMessage(mappedKey);
      if (msg) {
        setServerError(msg);
      }
    }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  const isBusy = isSubmitting || oauthPending;

  async function onSubmit(values: LoginValues) {
    if (oauthPending) return;
    setServerError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };
      if (!res.ok) {
        setServerError(data.error || "Unable to sign in. Please verify your credentials.");
        return;
      }
      const fallbackRoleDest = sanitizeAuthRedirectPath(data.redirectTo, "/dashboard");
      const destination =
        safeExplicitRedirect && safeExplicitRedirect !== "/dashboard"
          ? safeExplicitRedirect
          : fallbackRoleDest;
      router.push(destination);
      router.refresh();
    } catch {
      setServerError("Unable to connect to authentication service.");
    }
  }

  return (
    <Card className="w-full max-w-md border-slate-200 shadow-lg">
      <CardHeader className="space-y-2 text-center">
        <div className="flex justify-center pb-2">
          <BrandLogo showTagline />
        </div>
        <h1 className="font-serif text-2xl font-bold leading-tight tracking-tight text-navy-800">
          Sign in to BizNexpedia
        </h1>
        <CardDescription>
          Access your Contributor Portal or Editorial Workspace
        </CardDescription>
      </CardHeader>
      <CardContent>
        {serverError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email address</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                id="email"
                type="email"
                placeholder="you@organisation.in"
                className="pl-9"
                disabled={isBusy}
                {...register("email")}
              />
            </div>
            {errors.email && (
              <p className="text-xs text-red-600">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link
                href="/auth/forgot-password"
                className="text-xs font-medium text-royal-600 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                className="pl-9"
                disabled={isBusy}
                {...register("password")}
              />
            </div>
            {errors.password && (
              <p className="text-xs text-red-600">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" variant="royal" className="w-full" disabled={isBusy}>
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              "Sign In"
            )}
          </Button>
        </form>

        <OrContinueWithDivider />

        <GoogleOAuthButton
          redirectTo={safeExplicitRedirect || undefined}
          disabled={isSubmitting}
          onPendingChange={setOauthPending}
          onError={setServerError}
        />

        <div className="mt-6 border-t border-slate-100 pt-4 text-center text-sm text-slate-600">
          New to BizNexpedia?{" "}
          <Link
            href={
              safeExplicitRedirect
                ? `/auth/register?redirect=${encodeURIComponent(safeExplicitRedirect)}`
                : "/auth/register"
            }
            className="font-semibold text-royal-600 hover:underline"
          >
            Create contributor account
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 editorial-grid-bg">
      <Suspense fallback={<div className="text-sm text-slate-500">Loading sign-in...</div>}>
        <LoginFormInner />
      </Suspense>
    </main>
  );
}
