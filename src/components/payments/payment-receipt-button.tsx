"use client";

import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function PaymentReceiptButton({
  planCode,
  orderId,
  paymentId,
  paymentMethod,
  amountPaise,
  status,
  customerEmail,
  customerName,
  paidAtIso,
  refundId,
  refundAmountPaise,
}: {
  planCode: string;
  orderId: string | null;
  paymentId: string | null;
  paymentMethod?: string | null;
  amountPaise: number;
  status: string;
  customerEmail: string;
  customerName?: string;
  paidAtIso: string;
  refundId?: string | null;
  refundAmountPaise?: number;
}) {
  function openPrintableReceipt() {
    const win = window.open("", "_blank", "noopener,noreferrer,width=720,height=640");
    if (!win) return;

    const amountFormatted = formatInrFromPaise(amountPaise, true);
    const refundFormatted =
      refundAmountPaise && refundAmountPaise > 0
        ? formatInrFromPaise(refundAmountPaise, true)
        : null;
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>BizNexpedia Payment Receipt - ${escapeHtml(paymentId || orderId || planCode)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
    .box { max-width: 640px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 10px; padding: 24px; }
    .header { display: flex; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0; color: #0B1F3A; }
    .muted { color: #64748b; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    td { padding: 8px 4px; border-bottom: 1px solid #f1f5f9; }
    .label { color: #475569; width: 42%; }
    .val { font-weight: 600; word-break: break-all; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="header">
      <div>
        <h1>BizNexpedia</h1>
        <div class="muted">Official Transaction Receipt</div>
      </div>
      <div style="text-align:right">
        <div style="font-weight:700;text-transform:uppercase">${escapeHtml(status)}</div>
        <div class="muted">${escapeHtml(formatIstDateTime(paidAtIso, true))}</div>
      </div>
    </div>
    <table>
      <tr><td class="label">Customer</td><td class="val">${escapeHtml(customerName || customerEmail)} (${escapeHtml(customerEmail)})</td></tr>
      <tr><td class="label">Plan / Code</td><td class="val">${escapeHtml(planCode)}</td></tr>
      <tr><td class="label">Razorpay Order ID</td><td class="val">${escapeHtml(orderId || "—")}</td></tr>
      <tr><td class="label">Razorpay Payment ID</td><td class="val">${escapeHtml(paymentId || "—")}</td></tr>
      <tr><td class="label">Payment Method</td><td class="val">${escapeHtml((paymentMethod || "Razorpay Checkout").toUpperCase())}</td></tr>
      <tr><td class="label">Total Amount (INR)</td><td class="val">${escapeHtml(amountFormatted)}</td></tr>
      ${refundFormatted ? `<tr><td class="label">Refund (${escapeHtml(refundId || "Processed")})</td><td class="val" style="color:#b91c1c">${escapeHtml(refundFormatted)}</td></tr>` : ""}
    </table>
    <p class="muted" style="margin-top:20px;">Subscriptions unlock billing &amp; directory contact entitlements only. Editorial review remains strictly independent.</p>
    <button onclick="window.print()" style="margin-top:12px;padding:8px 14px;background:#0B1F3A;color:#fff;border:none;border-radius:6px;cursor:pointer;">Print / Save PDF</button>
  </div>
</body>
</html>`;

    win.document.write(html);
    win.document.close();
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={openPrintableReceipt}
      className="h-7 px-2 text-xs"
    >
      <FileText className="h-3 w-3" />
      Receipt
    </Button>
  );
}
