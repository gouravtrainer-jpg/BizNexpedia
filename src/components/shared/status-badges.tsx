import { BadgeCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type {
  EditorialStatus,
  PaymentStatus,
  PublicationStatus,
  SubscriptionStatus,
  VerificationStatus,
} from "@/types/database";

export function EditorialStatusBadge({ status }: { status: EditorialStatus }) {
  const map: Record<EditorialStatus, { label: string; variant: "neutral" | "royal" | "warning" | "success" | "danger" }> = {
    draft: { label: "Draft", variant: "neutral" },
    submitted: { label: "Submitted", variant: "royal" },
    under_review: { label: "Under Review", variant: "warning" },
    changes_requested: { label: "Changes Requested", variant: "warning" },
    approved: { label: "Approved", variant: "success" },
    rejected: { label: "Rejected", variant: "danger" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function PublicationStatusBadge({ status }: { status: PublicationStatus }) {
  const map: Record<PublicationStatus, { label: string; variant: "neutral" | "success" | "danger" }> = {
    unpublished: { label: "Unpublished", variant: "neutral" },
    published: { label: "Published", variant: "success" },
    suspended: { label: "Suspended", variant: "danger" },
    archived: { label: "Archived", variant: "neutral" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function PaymentStatusBadge({
  status,
  gatewayStatus,
}: {
  status: PaymentStatus;
  gatewayStatus?: string | null;
}) {
  if (status === "pending" && gatewayStatus === "authorized") {
    return <Badge variant="royal">Processing (Authorized)</Badge>;
  }
  if (status === "paid" && gatewayStatus === "refund_initiated") {
    return <Badge variant="warning">Refund Initiated</Badge>;
  }
  const map: Record<PaymentStatus, { label: string; variant: "neutral" | "warning" | "success" | "danger" }> = {
    not_required: { label: "Free / Exempt", variant: "neutral" },
    pending: { label: "Payment Pending", variant: "warning" },
    paid: { label: "Paid", variant: "success" },
    failed: { label: "Payment Failed", variant: "danger" },
    refunded: { label: "Refunded", variant: "neutral" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function VerificationStatusBadge({ status }: { status: VerificationStatus }) {
  if (status === "verified") {
    return (
      <Badge variant="gold" className="gap-1">
        <BadgeCheck className="h-3.5 w-3.5 text-gold-600" />
        Verified Profile
      </Badge>
    );
  }
  const map: Record<Exclude<VerificationStatus, "verified">, { label: string; variant: "neutral" | "royal" | "warning" | "danger" }> = {
    not_requested: { label: "Not Verified", variant: "neutral" },
    pending: { label: "Verification Pending", variant: "royal" },
    rejected: { label: "Verification Declined", variant: "danger" },
    more_info_required: { label: "Info Requested", variant: "warning" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function SubscriptionStatusBadge({ status }: { status: SubscriptionStatus }) {
  const map: Record<SubscriptionStatus, { label: string; variant: "neutral" | "success" | "warning" | "danger" }> = {
    not_applicable: { label: "N/A", variant: "neutral" },
    active: { label: "Active", variant: "success" },
    expiring: { label: "Expiring Soon", variant: "warning" },
    expired: { label: "Expired", variant: "danger" },
    cancelled: { label: "Cancelled", variant: "neutral" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
