"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from "lucide-react";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { z } from "zod";

type ForgotValues = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  async function onSubmit(values: ForgotValues) {
    setServerError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setServerError(data.error || "Failed to send password reset instructions.");
        return;
      }
      setSentEmail((data.email as string) || values.email.trim().toLowerCase());
      setOtpCode("");
      setOtpError(null);
    } catch {
      setServerError("Failed to send password reset instructions.");
    }
  }

  async function handleVerifyRecoveryOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!sentEmail || verifyingOtp) return;
    setOtpError(null);

    const cleanedCode = otpCode.replace(/\s+/g, "");
    if (!/^[0-9]{6,8}$/.test(cleanedCode)) {
      setOtpError("Enter the 6 to 8 digit recovery code from your email.");
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: sentEmail,
          token: cleanedCode,
          type: "recovery",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtpError(data.error || "Invalid or expired recovery code.");
        return;
      }
      router.push((data.redirectTo as string) || "/auth/reset-password");
      router.refresh();
    } catch {
      setOtpError("Network error verifying recovery code.");
    } finally {
      setVerifyingOtp(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 editorial-grid-bg">
      <Card className="w-full max-w-md border-slate-200 shadow-lg">
        <CardHeader className="space-y-2 text-center">
          <div className="flex justify-center pb-2">
            <BrandLogo />
          </div>
          <CardTitle className="text-2xl font-serif text-navy-800">Reset Password</CardTitle>
          <CardDescription>
            Enter your registered email to receive a password recovery code or link
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sentEmail ? (
            <div className="space-y-4">
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center">
                <MailCheck className="mx-auto h-9 w-9 text-emerald-600" />
                <p className="text-sm font-medium text-emerald-900">
                  Check <strong>{sentEmail}</strong>
                </p>
                <p className="text-xs leading-relaxed text-emerald-800">
                  If a registered account exists for this email, we sent recovery instructions.
                  You can enter your 8-digit recovery code below or open the link in your inbox.
                </p>
              </div>

              {otpError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{otpError}</span>
                </div>
              )}

              <form onSubmit={handleVerifyRecoveryOtp} className="space-y-3" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="recoveryOtp">Recovery Code (if shown in email)</Label>
                  <Input
                    id="recoveryOtp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    disabled={verifyingOtp}
                    placeholder="Enter 8-digit code"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, ""))}
                    className="text-center font-mono text-lg font-bold tracking-[0.2em] placeholder:tracking-[0.15em]"
                  />
                </div>
                <Button
                  type="submit"
                  variant="royal"
                  className="w-full"
                  disabled={verifyingOtp || otpCode.length < 6}
                >
                  {verifyingOtp ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying Code...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Verify Code &amp; Reset Password
                    </>
                  )}
                </Button>
              </form>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSentEmail(null);
                    setOtpError(null);
                  }}
                  className="font-medium text-royal-600 hover:underline"
                >
                  Try another email
                </button>
                <Link href="/auth/login" className="font-medium text-slate-600 hover:underline">
                  Back to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {serverError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{serverError}</span>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email address</Label>
                <Input id="email" type="email" placeholder="you@domain.in" {...register("email")} />
                {errors.email && (
                  <p className="text-xs text-red-600">{errors.email.message}</p>
                )}
              </div>
              <Button type="submit" variant="royal" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send Recovery Email"}
              </Button>
              <div className="text-center text-sm">
                <Link href="/auth/login" className="text-slate-600 hover:text-navy-800">
                  Return to Sign In
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
