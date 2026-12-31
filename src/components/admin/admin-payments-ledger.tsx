"use client";

import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPaymentActions } from "@/components/admin/admin-payment-actions";
import { PaymentStatusBadge } from "@/components/shared/status-badges";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import type { PaymentStatus } from "@/types/database";

export interface AdminLedgerPaymentRow {
  id: string;
  scope: "account" | "profile";
  customerName: string;
  customerEmail: string;
  subjectLabel: string;
  subjectSubLabel?: string | null;
  planCode: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  paymentMethod: string | null;
  signatureVerified: boolean;
  amountPaise: number;
  status: PaymentStatus;
  gatewayStatus: string | null;
  failureReason?: string | null;
  refundId: string | null;
  refundAmountPaise: number;
  refundReason: string | null;
  timestampIso: string;
}

type StatusFilter = "all" | "paid" | "pending" | "failed" | "refunded";

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function AdminPaymentsLedger({
  rows,
  hasCredentials,
}: {
  rows: AdminLedgerPaymentRow[];
  hasCredentials: boolean;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | "account" | "profile">("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (scopeFilter !== "all" && r.scope !== scopeFilter) return false;
      if (!q) return true;
      return [
        r.customerName,
        r.customerEmail,
        r.subjectLabel,
        r.subjectSubLabel ?? "",
        r.planCode,
        r.razorpayOrderId ?? "",
        r.razorpayPaymentId ?? "",
        r.refundId ?? "",
        r.status,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [rows, query, statusFilter, scopeFilter]);

  function handleExportCsv() {
    const headers = [
      "Scope",
      "Customer Name",
      "Customer Email",
      "Subject / Plan",
      "Plan Code",
      "Order ID",
      "Payment ID",
      "Method",
      "Amount (INR)",
      "Status",
      "Gateway Status",
      "Refund ID",
      "Refund Amount (INR)",
      "Refund Reason",
      "Timestamp (IST)",
    ];
    const csvLines = [headers.map(escapeCsvCell).join(",")];
    for (const r of filtered) {
      csvLines.push(
        [
          r.scope,
          r.customerName,
          r.customerEmail,
          r.subjectLabel,
          r.planCode,
          r.razorpayOrderId ?? "",
          r.razorpayPaymentId ?? "",
          r.paymentMethod ?? "",
          (r.amountPaise / 100).toFixed(2),
          r.status,
          r.gatewayStatus ?? "",
          r.refundId ?? "",
          (r.refundAmountPaise / 100).toFixed(2),
          r.refundReason ?? "",
          formatIstDateTime(r.timestampIso, true),
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }
    const blob = new Blob([csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `biznexpedia-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search customer, email, order/payment ID, refund ID..."
            className="pl-9 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["all", "paid", "pending", "failed", "refunded"] as const).map((s) => (
            <Button
              key={s}
              type="button"
              size="sm"
              variant={statusFilter === s ? "royal" : "outline"}
              onClick={() => setStatusFilter(s)}
              className="h-8 text-xs capitalize"
            >
              {s === "paid" ? "Successful" : s}
            </Button>
          ))}

          <select
            aria-label="Filter transaction scope"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as "all" | "account" | "profile")}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-navy-900"
          >
            <option value="all">All Types</option>
            <option value="account">Account Subscriptions</option>
            <option value="profile">Directory Profiles</option>
          </select>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="h-8 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV ({filtered.length})
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-slate-500">No matching Razorpay transactions found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="pb-3 pr-4">Customer / Subject</th>
                <th className="pb-3 pr-4">Plan &amp; Method</th>
                <th className="pb-3 pr-4">Order / Payment ID</th>
                <th className="pb-3 pr-4">Amount</th>
                <th className="pb-3 pr-4">Status</th>
                <th className="pb-3 pr-4">Date (IST)</th>
                <th className="pb-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((row) => (
                <tr key={`${row.scope}-${row.id}`}>
                  <td className="py-3 pr-4 align-top">
                    <p className="font-medium text-navy-900">{row.customerName}</p>
                    <p className="text-xs text-slate-500">{row.customerEmail}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {row.subjectLabel}
                      {row.subjectSubLabel ? ` (${row.subjectSubLabel})` : ""}
                    </p>
                  </td>
                  <td className="py-3 pr-4 align-top text-xs">
                    <p className="font-mono text-navy-900">{row.planCode}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {row.scope}
                      </Badge>
                      {row.paymentMethod && (
                        <Badge variant="neutral" className="text-[10px] uppercase">
                          {row.paymentMethod}
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-4 align-top font-mono text-xs">
                    <div>{row.razorpayOrderId || "—"}</div>
                    <div className="text-slate-400">{row.razorpayPaymentId || "—"}</div>
                    {row.refundId && <div className="text-red-700">Refund: {row.refundId}</div>}
                  </td>
                  <td className="py-3 pr-4 align-top font-semibold">
                    <div>{formatInrFromPaise(row.amountPaise, true)}</div>
                    {row.refundAmountPaise > 0 && (
                      <p className="text-[11px] font-normal text-red-700">
                        Refunded {formatInrFromPaise(row.refundAmountPaise, true)}
                      </p>
                    )}
                  </td>
                  <td className="py-3 pr-4 align-top">
                    <div className="flex flex-wrap items-center gap-1">
                      <PaymentStatusBadge status={row.status} gatewayStatus={row.gatewayStatus} />
                      {row.signatureVerified && (
                        <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-200">
                          Sig Verified
                        </Badge>
                      )}
                    </div>
                    {row.failureReason && row.status === "failed" && (
                      <p className="mt-1 text-[11px] text-red-700">{row.failureReason}</p>
                    )}
                    {row.refundReason && (
                      <p className="mt-1 text-[11px] text-slate-500">{row.refundReason}</p>
                    )}
                  </td>
                  <td className="py-3 pr-4 align-top text-xs text-slate-500">
                    {formatIstDateTime(row.timestampIso, true)}
                  </td>
                  <td className="py-3 text-right align-top">
                    <AdminPaymentActions
                      scope={row.scope}
                      paymentId={row.id}
                      status={row.status}
                      amountPaise={row.amountPaise}
                      alreadyRefundedPaise={row.refundAmountPaise}
                      hasOrderId={Boolean(row.razorpayOrderId)}
                      hasPaymentId={Boolean(row.razorpayPaymentId)}
                      hasCredentials={hasCredentials}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
