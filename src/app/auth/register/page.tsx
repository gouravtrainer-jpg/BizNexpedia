"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { registerSchema } from "@/lib/validation/schemas";
import { PHONE_COUNTRY_CODES } from "@/lib/india/constants";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import type { z } from "zod";

type RegisterValues = z.infer<typeof registerSchema>;

function RegisterFormInner() {
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect") ?? "";
  const safeRedirect =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") && !rawRedirect.startsWith("/\\")
      ? rawRedirect
      : "";
  const loginHref = safeRedirect
    ? `/auth/login?redirect=${encodeURIComponent(safeRedirect)}`
    : "/auth/login";

  const [serverError, setServerError] = useState<string | null>(null);
  const [successEmail, setSuccessEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      phoneCountryCode: "+91",
      accountType: "individual",
    },
  });
  const selectedAccountType = watch("accountType") ?? "individual";

  async function onSubmit(values: RegisterValues) {
    setServerError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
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
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{serverError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Account Type *</Label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setValue("accountType", "individual")}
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
                      onClick={() => setValue("accountType", "business")}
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
                  <Input id="fullName" placeholder="e.g., Ananya Deshmukh" {...register("fullName")} />
                  {errors.fullName && (
                    <p className="text-xs text-red-600">{errors.fullName.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email">Email Address</Label>
                  <Input id="email" type="email" placeholder="ananya@company.in" {...register("email")} />
                  {errors.email && (
                    <p className="text-xs text-red-600">{errors.email.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="phoneCountryCode">Code</Label>
                    <select
                      id="phoneCountryCode"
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
                    <Input id="phoneNumber" placeholder="9876543210" {...register("phoneNumber")} />
                    {errors.phoneNumber && (
                      <p className="text-xs text-red-600">{errors.phoneNumber.message}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="Min 8 chars, 1 uppercase, 1 number"
                    {...register("password")}
                  />
                  {errors.password && (
                    <p className="text-xs text-red-600">{errors.password.message}</p>
                  )}
                </div>

                <Button type="submit" variant="royal" className="w-full" disabled={isSubmitting}>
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
