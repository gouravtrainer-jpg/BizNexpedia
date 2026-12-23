"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { sanitizeAuthRedirectPath } from "@/lib/auth/oauth";
import { registerFormSchema } from "@/lib/validation/schemas";
import { PHONE_COUNTRY_CODES } from "@/lib/india/constants";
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

type RegisterFormValues = z.infer<typeof registerFormSchema>;

function RegisterFormInner() {
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect") ?? "";
  const safeRedirect = sanitizeAuthRedirectPath(rawRedirect, "");
  const loginHref = safeRedirect
    ? `/auth/login?redirect=${encodeURIComponent(safeRedirect)}`
    : "/auth/login";

  const [serverError, setServerError] = useState<string | null>(null);
  const [successEmail, setSuccessEmail] = useState<string | null>(null);
  const [oauthPending, setOauthPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    trigger,
    formState: { errors, isSubmitting, isValid },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    mode: "onChange",
    reValidateMode: "onChange",
    defaultValues: {
      fullName: "",
      email: "",
      phoneCountryCode: "+91",
      phoneNumber: "",
      password: "",
      confirmPassword: "",
      accountType: "individual",
    },
  });

  const selectedAccountType = watch("accountType") ?? "individual";
  const passwordValue = watch("password") ?? "";
  const confirmPasswordValue = watch("confirmPassword") ?? "";
  const isBusy = isSubmitting || oauthPending;

  useEffect(() => {
    if (confirmPasswordValue.length > 0) {
      void trigger("confirmPassword");
    }
  }, [passwordValue, confirmPasswordValue, trigger]);

  async function onSubmit(values: RegisterFormValues) {
    if (oauthPending) return;
    setServerError(null);
    const { confirmPassword: _discardConfirmPassword, ...apiPayload } = values;
    void _discardConfirmPassword;

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...apiPayload,
          redirectTo: safeRedirect || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setServerError(data.error || "Unable to create contributor account.");
        return;
      }
      setSuccessEmail(values.email);
    } catch {
      setServerError("Unable to connect to authentication service.");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 editorial-grid-bg">
      <Card className="w-full max-w-md border-slate-200 shadow-lg">
        <CardHeader className="space-y-2 text-center">
          <div className="flex justify-center pb-2">
            <BrandLogo showTagline />
          </div>
          <h1 className="font-serif text-2xl font-bold leading-tight tracking-tight text-navy-800">
            Create Contributor Account
          </h1>
          <CardDescription>
            Publish and manage profiles across Individuals, Businesses, Brands, Organisations & Institutions
          </CardDescription>
        </CardHeader>
        <CardContent>
          {successEmail ? (
            <div className="space-y-4 rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <div className="space-y-1">
                <h3 className="font-semibold text-emerald-900">Verify your email address</h3>
                <p className="text-sm text-emerald-800">
                  We sent a verification link to <strong>{successEmail}</strong>. Confirm your email to activate your Contributor Portal.
                </p>
              </div>
              <Button asChild variant="outline" className="w-full">
                <Link href={loginHref}>Return to Sign In</Link>
              </Button>
            </div>
          ) : (
            <>
              {serverError && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{serverError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <Label>Account Type *</Label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setValue("accountType", "individual", { shouldValidate: true })}
                      className={`rounded-lg border p-2.5 text-left transition ${
                        selectedAccountType === "individual"
                          ? "border-royal-600 bg-royal-50 text-navy-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <p className="text-sm font-semibold">Individual</p>
                      <p className="text-[11px] text-slate-500">Free ₹0 · Premium ₹299/yr</p>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setValue("accountType", "business", { shouldValidate: true })}
                      className={`rounded-lg border p-2.5 text-left transition ${
                        selectedAccountType === "business"
                          ? "border-royal-600 bg-royal-50 text-navy-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <p className="text-sm font-semibold">Business</p>
                      <p className="text-[11px] text-slate-500">Free ₹0 · Premium ₹499/yr</p>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="fullName">Full Name</Label>
                  <Input
                    id="fullName"
                    disabled={isBusy}
                    placeholder="e.g., Ananya Deshmukh"
                    {...register("fullName")}
                  />
                  {errors.fullName && (
                    <p className="text-xs text-red-600">{errors.fullName.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    disabled={isBusy}
                    placeholder="ananya@company.in"
                    {...register("email")}
                  />
                  {errors.email && (
                    <p className="text-xs text-red-600">{errors.email.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="phoneCountryCode">Code</Label>
                    <select
                      id="phoneCountryCode"
                      disabled={isBusy}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-600"
                      {...register("phoneCountryCode")}
                    >
                      {PHONE_COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <Label htmlFor="phoneNumber">Phone (Optional)</Label>
                    <Input
                      id="phoneNumber"
                      disabled={isBusy}
                      placeholder="9876543210"
                      {...register("phoneNumber")}
                    />
                    {errors.phoneNumber && (
                      <p className="text-xs text-red-600">{errors.phoneNumber.message}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      disabled={isBusy}
                      autoComplete="new-password"
                      placeholder="Min 8 chars, 1 uppercase, 1 number"
                      className="pr-10"
                      {...register("password")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {errors.password && (
                    <p role="alert" className="text-xs text-red-600">
                      {errors.password.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">Confirm Password</Label>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      disabled={isBusy}
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      className="pr-10"
                      {...register("confirmPassword")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword
                          ? "Hide confirm password"
                          : "Show confirm password"
                      }
                      aria-pressed={showConfirmPassword}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {errors.confirmPassword && (
                    <p role="alert" className="text-xs text-red-600">
                      {errors.confirmPassword.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  variant="royal"
                  className="w-full"
                  disabled={isBusy || !isValid}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creating Account...
                    </>
                  ) : (
                    "Create Contributor Account"
                  )}
                </Button>
              </form>

              <OrContinueWithDivider />

              <GoogleOAuthButton
                redirectTo={safeRedirect || undefined}
                disabled={isSubmitting}
                onPendingChange={setOauthPending}
                onError={setServerError}
              />

              <div className="mt-6 border-t border-slate-100 pt-4 text-center text-sm text-slate-600">
                Already have an account?{" "}
                <Link href={loginHref} className="font-semibold text-royal-600 hover:underline">
                  Sign in
                </Link>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50">
          <Loader2 className="h-6 w-6 animate-spin text-navy-800" />
        </main>
      }
    >
      <RegisterFormInner />
    </Suspense>
  );
}
