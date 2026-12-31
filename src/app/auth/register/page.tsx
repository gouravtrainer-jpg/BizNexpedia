"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { sanitizeAuthRedirectPath } from "@/lib/auth/oauth";
import { validateRawProfileImageFile } from "@/lib/media/image-crop";
import { registerFormSchema } from "@/lib/validation/schemas";
import { PHONE_COUNTRY_CODES } from "@/lib/india/constants";
import {
  GoogleOAuthButton,
  OrContinueWithDivider,
} from "@/components/auth/google-oauth-button";
import { BrandLogo } from "@/components/shared/brand-logo";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { ProfileImageCropModal } from "@/components/shared/profile-image-crop-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import type { z } from "zod";

type RegisterFormValues = z.infer<typeof registerFormSchema>;

function RegisterFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect") ?? "";
  const safeRedirect = sanitizeAuthRedirectPath(rawRedirect, "");
  const loginHref = safeRedirect
    ? `/auth/login?redirect=${encodeURIComponent(safeRedirect)}`
    : "/auth/login";

  const [serverError, setServerError] = useState<string | null>(null);
  const [otpTargetEmail, setOtpTargetEmail] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpStatusMsg, setOtpStatusMsg] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [oauthPending, setOauthPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarCropCandidate, setAvatarCropCandidate] = useState<File | null>(null);
  const [avatarPickError, setAvatarPickError] = useState<string | null>(null);
  const [pendingAvatar, setPendingAvatar] = useState<{
    file: File;
    previewUrl: string;
  } | null>(null);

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

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    return () => {
      if (pendingAvatar?.previewUrl) {
        URL.revokeObjectURL(pendingAvatar.previewUrl);
      }
    };
  }, [pendingAvatar]);

  function handleAvatarFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setAvatarPickError(null);
    const err = validateRawProfileImageFile(picked);
    if (err) {
      setAvatarPickError(err);
      return;
    }
    setAvatarCropCandidate(picked);
  }

  function handleAvatarCropApply(croppedFile: File) {
    setAvatarCropCandidate(null);
    setAvatarPickError(null);
    const previewUrl = URL.createObjectURL(croppedFile);
    setPendingAvatar((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file: croppedFile, previewUrl };
    });
  }

  function handleClearPendingAvatar() {
    setAvatarPickError(null);
    setPendingAvatar((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }

  async function uploadPendingRegistrationAvatar() {
    if (!pendingAvatar?.file) return;
    try {
      const fd = new FormData();
      fd.append("file", pendingAvatar.file);
      await fetch("/api/account/avatar", {
        method: "POST",
        credentials: "same-origin",
        body: fd,
      });
    } catch {
      // Non-fatal: account creation succeeds cleanly even if avatar upload fails
    }
  }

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

      if (data.requiresEmailOtp === false) {
        await uploadPendingRegistrationAvatar();
        router.push(data.redirectTo || "/dashboard");
        router.refresh();
        return;
      }

      setOtpTargetEmail((data.email as string) || values.email.trim().toLowerCase());
      setOtpCode("");
      setOtpError(null);
      setOtpStatusMsg(null);
      setResendCooldown(60);
    } catch {
      setServerError("Unable to connect to authentication service.");
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!otpTargetEmail || verifyingOtp) return;
    setOtpError(null);
    setOtpStatusMsg(null);

    const cleanedCode = otpCode.replace(/\s+/g, "");
    if (!/^[0-9]{6,8}$/.test(cleanedCode)) {
      setOtpError("Enter the 6 to 8 digit verification code sent to your email.");
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: otpTargetEmail,
          token: cleanedCode,
          redirectTo: safeRedirect || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtpError(data.error || "Invalid or expired verification code.");
        return;
      }

      await uploadPendingRegistrationAvatar();
      router.push((data.redirectTo as string) || "/dashboard");
      router.refresh();
    } catch {
      setOtpError("Network error verifying your code. Please try again.");
    } finally {
      setVerifyingOtp(false);
    }
  }

  async function handleResendOtp() {
    if (!otpTargetEmail || resendingOtp || resendCooldown > 0) return;
    setOtpError(null);
    setOtpStatusMsg(null);
    setResendingOtp(true);
    try {
      const res = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: otpTargetEmail,
          redirectTo: safeRedirect || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtpError(data.error || "Could not resend verification code.");
        return;
      }
      setOtpStatusMsg(`A new verification code has been sent to ${otpTargetEmail}.`);
      setResendCooldown(60);
    } catch {
      setOtpError("Network error resending verification code.");
    } finally {
      setResendingOtp(false);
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
          {otpTargetEmail ? (
            <div data-register-otp-step="true" className="space-y-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center">
                <MailCheck className="mx-auto h-9 w-9 text-emerald-600" />
                <h2 className="mt-2 font-semibold text-emerald-900">
                  Enter Email Verification Code
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                  We sent a verification code (OTP) to <strong>{otpTargetEmail}</strong>.
                  Enter the code below to verify your email and activate your account.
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

              {otpStatusMsg && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{otpStatusMsg}</span>
                </div>
              )}

              <form onSubmit={handleVerifyOtp} className="space-y-3.5" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="otpCode">Verification Code (OTP)</Label>
                  <Input
                    id="otpCode"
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
                    "Verify & Activate Account"
                  )}
                </Button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                <button
                  type="button"
                  disabled={resendingOtp || resendCooldown > 0}
                  onClick={handleResendOtp}
                  className="inline-flex items-center gap-1.5 font-semibold text-royal-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resendingOtp ? "animate-spin" : ""}`} />
                  {resendCooldown > 0
                    ? `Resend Code (${resendCooldown}s)`
                    : "Resend Code"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOtpTargetEmail(null);
                    setOtpError(null);
                    setOtpStatusMsg(null);
                  }}
                  className="font-medium text-slate-600 hover:text-navy-900 hover:underline"
                >
                  Change email
                </button>
              </div>

              <p className="text-center text-[11px] text-slate-500">
                Check your Spam or Promotions folder if you do not see the email within 60 seconds.
              </p>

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
                      onClick={() =>
                        setValue("accountType", "individual", { shouldValidate: true })
                      }
                      className={`rounded-lg border p-2.5 text-left transition ${
                        selectedAccountType === "individual"
                          ? "border-royal-600 bg-royal-50 text-navy-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <p className="text-sm font-semibold">Individual</p>
                      <p className="text-[11px] text-slate-500">Free ₹0 · Premium ₹399/yr</p>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setValue("accountType", "business", { shouldValidate: true })
                      }
                      className={`rounded-lg border p-2.5 text-left transition ${
                        selectedAccountType === "business"
                          ? "border-royal-600 bg-royal-50 text-navy-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <p className="text-sm font-semibold">Business</p>
                      <p className="text-[11px] text-slate-500">Free ₹0 · Premium ₹599/yr</p>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Profile Picture (Optional)</Label>
                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                    <MemberAvatar
                      src={pendingAvatar?.previewUrl}
                      name={watch("fullName")}
                      accountType={selectedAccountType}
                      size="md"
                      shape={selectedAccountType === "business" ? "rounded" : "circle"}
                    />
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={isBusy}
                        onChange={handleAvatarFilePick}
                        className="hidden"
                        aria-label="Choose registration profile picture"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => avatarInputRef.current?.click()}
                      >
                        <Camera className="h-3.5 w-3.5" />
                        {pendingAvatar ? "Change Photo" : "Upload & Crop"}
                      </Button>
                      {pendingAvatar && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={handleClearPendingAvatar}
                          aria-label="Remove selected registration photo"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  {avatarPickError && (
                    <p className="text-xs text-red-600">{avatarPickError}</p>
                  )}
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
      <ProfileImageCropModal
        open={Boolean(avatarCropCandidate)}
        file={avatarCropCandidate}
        cropShape={selectedAccountType === "business" ? "rounded-square" : "circle"}
        title="Crop Your Profile Picture"
        description="Reposition and zoom your photo before creating your BizNexpedia account."
        onCancel={() => setAvatarCropCandidate(null)}
        onApply={handleAvatarCropApply}
      />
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
