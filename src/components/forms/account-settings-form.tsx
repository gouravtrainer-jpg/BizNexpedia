"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Crown,
  KeyRound,
  Loader2,
  Save,
  Trash2,
  UserCheck,
} from "lucide-react";
import { PHONE_COUNTRY_CODES, formatIstDateTime } from "@/lib/india/constants";
import { validateRawProfileImageFile } from "@/lib/media/image-crop";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { ProfileImageCropModal } from "@/components/shared/profile-image-crop-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AccountType, AppRole } from "@/types/database";

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

export function AccountSettingsForm({
  email,
  roles,
  initialFullName,
  initialPhoneCode,
  initialPhoneNumber,
  initialAccountType = "individual",
  initialAvatarUrl = null,
  isPremiumActive = false,
  planLabel = "Individual Free",
  isExpired = false,
  expiresAt = null,
}: {
  email: string;
  roles: AppRole[];
  initialFullName: string;
  initialPhoneCode: string;
  initialPhoneNumber: string;
  initialAccountType?: AccountType;
  initialAvatarUrl?: string | null;
  isPremiumActive?: boolean;
  planLabel?: string;
  isExpired?: boolean;
  expiresAt?: string | null;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [avatarBusy, setAvatarBusy] = useState<"uploading" | "removing" | null>(null);
  const [avatarErr, setAvatarErr] = useState<string | null>(null);
  const [avatarOk, setAvatarOk] = useState<string | null>(null);

  const [fullName, setFullName] = useState(initialFullName);
  const accountType = initialAccountType;
  const [phoneCountryCode, setPhoneCountryCode] = useState(initialPhoneCode || "+91");
  const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [profileOk, setProfileOk] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [pwOk, setPwOk] = useState<string | null>(null);

  function broadcastAvatarUpdate(nextAvatarUrl: string | null, nextName?: string) {
    window.dispatchEvent(
      new CustomEvent("biznex:avatar-updated", {
        detail: {
          avatarUrl: nextAvatarUrl,
          ...(nextName ? { fullName: nextName } : {}),
        },
      })
    );
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setAvatarErr(null);
    setAvatarOk(null);

    const validationErr = validateRawProfileImageFile(file);
    if (validationErr) {
      setAvatarErr(validationErr);
      return;
    }

    setCropFile(file);
  }

  async function handleCroppedAvatarApply(croppedFile: File) {
    setCropFile(null);
    setAvatarErr(null);
    setAvatarOk(null);

    if (!ALLOWED_TYPES.has(croppedFile.type)) {
      setAvatarErr("Unsupported image format. Choose PNG, JPEG, or WebP.");
      return;
    }
    if (croppedFile.size <= 0 || croppedFile.size > MAX_BYTES) {
      setAvatarErr("Cropped profile photo must be under 5 MB.");
      return;
    }

    setAvatarBusy("uploading");
    try {
      const fd = new FormData();
      fd.append("file", croppedFile);

      const res = await fetch("/api/account/avatar", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAvatarErr(data.error || "Unable to upload profile photo.");
        return;
      }
      const nextUrl = (data.avatarUrl as string) || null;
      setAvatarUrl(nextUrl);
      setAvatarOk("Profile photo cropped and updated across your account.");
      broadcastAvatarUpdate(nextUrl, fullName);
      router.refresh();
    } catch {
      setAvatarErr("Network error uploading profile photo.");
    } finally {
      setAvatarBusy(null);
    }
  }

  async function handleRemovePhoto() {
    setAvatarErr(null);
    setAvatarOk(null);
    setAvatarBusy("removing");
    try {
      const res = await fetch("/api/account/avatar", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAvatarErr(data.error || "Could not remove profile photo.");
        return;
      }
      setAvatarUrl(null);
      setAvatarOk("Profile photo removed. Default avatar restored.");
      broadcastAvatarUpdate(null, fullName);
      router.refresh();
    } catch {
      setAvatarErr("Network error removing profile photo.");
    } finally {
      setAvatarBusy(null);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileErr(null);
    setProfileOk(null);
    setSavingProfile(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "profile",
          fullName,
          phoneCountryCode,
          phoneNumber,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileErr(data.error || "Unable to save account settings.");
        return;
      }
      setProfileOk("Account profile updated successfully.");
      broadcastAvatarUpdate(avatarUrl, fullName);
      router.refresh();
    } catch {
      setProfileErr("Network error saving account settings.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwErr(null);
    setPwOk(null);
    if (newPassword !== confirmPassword) {
      setPwErr("New password and confirmation do not match.");
      return;
    }
    setSavingPw(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "password",
          currentPassword,
          newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPwErr(data.error || "Unable to change password.");
        return;
      }
      setPwOk("Password updated securely.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setPwErr("Network error updating password.");
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Profile Photo & Membership Preview Card */}
      <Card>
        <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg text-navy-900">
              <Camera className="h-5 w-5 text-royal-600" />
              Profile Photo &amp; Member Appearance
            </CardTitle>
            <CardDescription>
              Upload PNG, JPEG, or WebP (max 5 MB). Active Premium subscribers receive a subscription membership frame automatically.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isPremiumActive ? "royal" : "neutral"} className="gap-1">
              {isPremiumActive && <Crown className="h-3 w-3 text-gold-400" />}
              {planLabel}
            </Badge>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/billing">Manage Plan</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {avatarErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{avatarErr}</span>
            </div>
          )}
          {avatarOk && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{avatarOk}</span>
            </div>
          )}

          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <MemberAvatar
              src={avatarUrl}
              name={fullName}
              email={email}
              accountType={initialAccountType}
              isPremiumActive={isPremiumActive}
              size="xl"
            />

            <div className="space-y-3">
              <div className="text-xs text-slate-600">
                {isPremiumActive ? (
                  <p>
                    <span className="font-semibold text-navy-900">
                      {initialAccountType === "business"
                        ? "Premium Business Member"
                        : "Premium Member – Active Subscription"}
                    </span>
                    {expiresAt ? ` · Valid until ${formatIstDateTime(expiresAt)}` : ""}
                  </p>
                ) : isExpired ? (
                  <p className="text-amber-800">
                    Your Premium subscription has expired; membership frame is paused until renewed.
                  </p>
                ) : (
                  <p>
                    Standard {initialAccountType === "business" ? "Business" : "Individual"} Free avatar. Subscription badges indicate active membership only (separate from independent identity verification).
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileSelected}
                  className="hidden"
                  aria-label="Choose profile photo file"
                />
                <Button
                  type="button"
                  variant="royal"
                  size="sm"
                  disabled={Boolean(avatarBusy)}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {avatarBusy === "uploading" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                  {avatarUrl ? "Change Photo" : "Upload Photo"}
                </Button>

                {avatarUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(avatarBusy)}
                    onClick={() => void handleRemovePhoto()}
                  >
                    {avatarBusy === "removing" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4 text-red-600" />
                    )}
                    Remove Photo
                  </Button>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-navy-900">
              <UserCheck className="h-5 w-5 text-royal-600" />
              Account Identity &amp; Contact Details
            </CardTitle>
            <CardDescription>
              Update your contributor display name, account type, and contact phone number.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {profileErr && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{profileErr}</span>
                </div>
              )}
              {profileOk && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{profileOk}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Registered Email</Label>
                <Input value={email} disabled className="bg-slate-100 text-slate-600" />
              </div>

              <div className="space-y-1.5">
                <Label>Assigned Roles</Label>
                <div className="flex flex-wrap gap-1.5">
                  {roles.map((role) => (
                    <Badge key={role} variant="royal">
                      {role}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="acct-type">Account Type</Label>
                <Input
                  id="acct-type"
                  value={
                    accountType === "business"
                      ? "Business Account (Free ₹0 · Premium ₹599/yr)"
                      : "Individual Account (Free ₹0 · Premium ₹399/yr)"
                  }
                  disabled
                  className="bg-slate-100 text-slate-700"
                />
                <p className="text-[11px] text-slate-500">
                  Account type is set at registration. Contact support if you need an administrator to review your account tier.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="acct-name">Full Name *</Label>
                <Input
                  id="acct-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-1 space-y-1.5">
                  <Label htmlFor="acct-code">Code</Label>
                  <select
                    id="acct-code"
                    value={phoneCountryCode}
                    onChange={(e) => setPhoneCountryCode(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-navy-900"
                  >
                    {PHONE_COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="acct-phone">Phone Number</Label>
                  <Input
                    id="acct-phone"
                    placeholder="98XXXXXXXX"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                  />
                </div>
              </div>

              <Button type="submit" variant="royal" disabled={savingProfile}>
                {savingProfile ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Account Profile
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-navy-900">
              <KeyRound className="h-5 w-5 text-navy-700" />
              Security &amp; Password
            </CardTitle>
            <CardDescription>
              Verify your current password before setting a new credential.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              {pwErr && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{pwErr}</span>
                </div>
              )}
              {pwOk && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{pwOk}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="cur-pw">Current Password *</Label>
                <Input
                  id="cur-pw"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="new-pw">New Password *</Label>
                <Input
                  id="new-pw"
                  type="password"
                  required
                  minLength={8}
                  placeholder="Minimum 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="conf-pw">Confirm New Password *</Label>
                <Input
                  id="conf-pw"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>

              <Button type="submit" variant="outline" disabled={savingPw}>
                {savingPw && <Loader2 className="h-4 w-4 animate-spin" />}
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <ProfileImageCropModal
        open={Boolean(cropFile)}
        file={cropFile}
        cropShape={initialAccountType === "business" ? "rounded-square" : "circle"}
        title="Crop Account Profile Picture"
        description="Adjust zoom and framing before updating your BizNexpedia account avatar."
        onCancel={() => setCropFile(null)}
        onApply={(croppedFile) => void handleCroppedAvatarApply(croppedFile)}
      />
    </div>
  );
}
