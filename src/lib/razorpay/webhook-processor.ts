import type { SupabaseClient } from "@supabase/supabase-js";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

export interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        method?: string;
        status?: string;
        error_description?: string;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        amount_paid?: number;
        currency?: string;
        status?: string;
        receipt?: string;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        notes?: Record<string, string>;
      };
    };
  };
}

export type WebhookClaimOutcome =
  | "claimed"
  | "reclaimed"
  | "already_processed"
  | "in_progress";

async function safeUpdateOptionalColumns(
  admin: SupabaseClient,
  table: "payments" | "article_payments",
  matchCol: "razorpay_order_id" | "razorpay_payment_id" | "id",
  matchVal: string,
  payload: Record<string, unknown>
) {
  try {
    await admin.from(table).update(payload).eq(matchCol, matchVal);
  } catch {
    // Optional tracking columns (e.g. gateway_status) may not exist prior to migration or in minimal mocks
  }
}

export async function claimWebhookEvent(
  admin: SupabaseClient,
  params: {
    eventId: string;
    eventType: string;
    payload: RazorpayWebhookPayload;
    staleAfterSeconds?: number;
  }
): Promise<WebhookClaimOutcome> {
  const { data, error } = await admin.rpc("claim_razorpay_webhook_event", {
    p_event_id: params.eventId,
    p_event_type: params.eventType,
    p_payload_json: params.payload,
    p_stale_after_seconds: params.staleAfterSeconds ?? 300,
  });

  if (error || typeof data !== "string") {
    throw new Error(error?.message || "Failed to claim webhook event");
  }

  if (
    data === "claimed" ||
    data === "reclaimed" ||
    data === "already_processed" ||
    data === "in_progress"
  ) {
    return data;
  }

  throw new Error(`Unexpected webhook claim outcome: ${data}`);
}

export async function processClaimedWebhookEvent(
  admin: SupabaseClient,
  params: {
    eventId: string;
    eventType: string;
    payload: RazorpayWebhookPayload;
  }
): Promise<void> {
  const { eventId, eventType, payload } = params;
  const paymentEntity = payload.payload?.payment?.entity;
  const orderEntity = payload.payload?.order?.entity;
  const refundEntity = payload.payload?.refund?.entity;

  try {
    if (eventType === "payment.authorized" && paymentEntity?.order_id) {
      // Record authorization strictly as processing — NEVER grant subscription before capture!
      const nowIso = new Date().toISOString();
      const patch = {
        razorpay_payment_id: paymentEntity.id ?? null,
        payment_method: paymentEntity.method ?? null,
        gateway_status: "authorized",
        updated_at: nowIso,
      };
      await safeUpdateOptionalColumns(
        admin,
        "payments",
        "razorpay_order_id",
        paymentEntity.order_id,
        patch
      );
      await safeUpdateOptionalColumns(
        admin,
        "article_payments",
        "razorpay_order_id",
        paymentEntity.order_id,
        patch
      );
    } else if (
      (eventType === "payment.captured" || eventType === "order.paid") &&
      (paymentEntity?.order_id || orderEntity?.id)
    ) {
      const orderId = paymentEntity?.order_id ?? orderEntity?.id ?? "";
      const amountPaise =
        typeof paymentEntity?.amount === "number"
          ? paymentEntity.amount
          : typeof orderEntity?.amount_paid === "number"
          ? orderEntity.amount_paid
          : typeof orderEntity?.amount === "number"
          ? orderEntity.amount
          : null;
      const currency = paymentEntity?.currency ?? orderEntity?.currency ?? null;

      const { data: capRes, error } = await admin.rpc("process_razorpay_payment_captured", {
        p_order_id: orderId,
        p_payment_id: paymentEntity?.id ?? null,
        p_method: paymentEntity?.method ?? null,
        p_amount_paise: amountPaise,
        p_currency: currency,
      });
      if (error) {
        throw new Error(`Payment capture settlement failed: ${error.message}`);
      }

      const capRecord = capRes as
        | { status?: string; scope?: string; userId?: string; profileId?: string }
        | null;
      if (capRecord?.status === "captured" && capRecord.userId) {
        try {
          await dispatchNotification({
            userId: capRecord.userId,
            profileId: capRecord.profileId ?? null,
            type: "payment_succeeded",
            title: "Payment Confirmed",
            message: `Your Razorpay payment (${paymentEntity?.id || orderId}) has been captured and your subscription is now active.`,
            actionUrl: "/dashboard/billing",
          });
        } catch (notifErr) {
          console.error("[Razorpay Webhook] Non-fatal capture notification error:", notifErr);
        }
      }
    } else if (eventType === "payment.failed" && paymentEntity?.order_id) {
      const { data: failRes, error } = await admin.rpc("process_razorpay_payment_failed", {
        p_order_id: paymentEntity.order_id,
        p_failure_reason: paymentEntity.error_description ?? "Payment failed",
      });
      if (error) {
        throw new Error(`Payment failure settlement failed: ${error.message}`);
      }

      const failRecord = failRes as
        | { status?: string; profileId?: string; userId?: string }
        | null;
      if (failRecord?.status === "failed_recorded" && failRecord.userId && failRecord.profileId) {
        try {
          await dispatchNotification({
            userId: failRecord.userId,
            profileId: failRecord.profileId,
            type: "payment_failed",
            title: "Payment Failed",
            message: `Payment attempt failed (${paymentEntity.error_description || "Bank/Gateway declined"}).`,
            actionUrl: "/dashboard/billing",
          });
        } catch (notifErr) {
          console.error("[Razorpay Webhook] Non-fatal notification error:", notifErr);
        }
      } else if (failRecord?.status === "ignored_unknown_order") {
        // Fallback for account/article subscription orders stored in article_payments
        const { data: artPay } = await admin
          .from("article_payments")
          .select("id, user_id, status")
          .eq("razorpay_order_id", paymentEntity.order_id)
          .maybeSingle();

        const typedArtPay = artPay as
          | { id: string; user_id: string; status: string }
          | null;

        if (typedArtPay && typedArtPay.status === "pending") {
          const failureReason =
            paymentEntity.error_description || "Payment failed or declined";
          await admin
            .from("article_payments")
            .update({
              status: "failed",
              failure_reason: failureReason,
              updated_at: new Date().toISOString(),
            })
            .eq("id", typedArtPay.id)
            .eq("status", "pending");

          try {
            await dispatchNotification({
              userId: typedArtPay.user_id,
              type: "payment_failed",
              title: "Subscription Payment Failed",
              message: `Subscription payment attempt failed (${failureReason}). You can retry from Billing.`,
              actionUrl: "/dashboard/billing",
            });
          } catch (notifErr) {
            console.error("[Razorpay Webhook] Non-fatal notification error:", notifErr);
          }
        }
      }
    } else if (eventType === "refund.created" && refundEntity?.payment_id) {
      const nowIso = new Date().toISOString();
      const patch = {
        refund_id: refundEntity.id ?? null,
        gateway_status: "refund_initiated",
        updated_at: nowIso,
      };
      await safeUpdateOptionalColumns(
        admin,
        "payments",
        "razorpay_payment_id",
        refundEntity.payment_id,
        patch
      );
      await safeUpdateOptionalColumns(
        admin,
        "article_payments",
        "razorpay_payment_id",
        refundEntity.payment_id,
        patch
      );
    } else if (eventType === "refund.processed" && refundEntity?.payment_id) {
      const { data: refundRes, error } = await admin.rpc("process_razorpay_payment_refunded", {
        p_payment_id: refundEntity.payment_id,
        p_refund_id: refundEntity.id ?? null,
        p_refund_amount_paise:
          typeof refundEntity.amount === "number" ? refundEntity.amount : null,
      });
      if (error) {
        throw new Error(`Payment refund settlement failed: ${error.message}`);
      }

      const refundRecord = refundRes as
        | { status?: string; userId?: string; profileId?: string; isFullRefund?: boolean }
        | null;
      if (refundRecord?.status === "ignored_unknown_payment") {
        // Fallback for account/article subscription refunds stored in article_payments
        const { data: artPay } = await admin
          .from("article_payments")
          .select("id, user_id, status, amount_paise")
          .eq("razorpay_payment_id", refundEntity.payment_id)
          .maybeSingle();

        const typedArtPay = artPay as
          | { id: string; user_id: string; status: string; amount_paise: number }
          | null;

        if (typedArtPay && typedArtPay.status === "paid") {
          const refundAmount =
            typeof refundEntity.amount === "number"
              ? refundEntity.amount
              : typedArtPay.amount_paise;
          if (refundAmount < 0 || refundAmount > typedArtPay.amount_paise) {
            throw new Error("Refund amount exceeds original paid account payment amount");
          }

          const nowIso = new Date().toISOString();
          await admin
            .from("article_payments")
            .update({
              status: "refunded",
              refund_id: refundEntity.id ?? null,
              refund_amount_paise: refundAmount,
              updated_at: nowIso,
            })
            .eq("id", typedArtPay.id)
            .eq("status", "paid");

          if (refundAmount >= typedArtPay.amount_paise) {
            await admin
              .from("article_subscriptions")
              .update({
                status: "cancelled",
                cancelled_at: nowIso,
                updated_at: nowIso,
              })
              .eq("payment_id", typedArtPay.id)
              .in("status", ["active", "expiring"]);
          }

          try {
            await dispatchNotification({
              userId: typedArtPay.user_id,
              type: "payment_refunded",
              title: "Refund Processed",
              message: `Your Razorpay refund (${refundEntity.id || refundEntity.payment_id}) has been processed cleanly.`,
              actionUrl: "/dashboard/billing",
            });
          } catch {
            // non-fatal
          }
        }
      } else if (refundRecord?.status === "refunded" && refundRecord.userId) {
        try {
          await dispatchNotification({
            userId: refundRecord.userId,
            profileId: refundRecord.profileId ?? null,
            type: "payment_refunded",
            title: "Refund Processed",
            message: `Your Razorpay refund (${refundEntity.id || refundEntity.payment_id}) has been processed cleanly.`,
            actionUrl: "/dashboard/billing",
          });
        } catch {
          // non-fatal
        }
      }
    }

    const { error: doneErr } = await admin
      .from("payment_webhook_events")
      .update({
        processing_status: "processed",
        processed_at: new Date().toISOString(),
        processing_error: null,
      })
      .eq("razorpay_event_id", eventId);

    if (doneErr) {
      throw new Error(`Failed to finalize webhook status: ${doneErr.message}`);
    }
  } catch (err) {
    const safeInternalReason =
      err instanceof Error ? err.message.slice(0, 500) : "Processing error";

    console.error("[Razorpay Webhook] Processing failed:", {
      eventId,
      eventType,
      error: safeInternalReason,
    });

    const { error: markFailErr } = await admin
      .from("payment_webhook_events")
      .update({
        processing_status: "failed",
        processing_error: safeInternalReason,
      })
      .eq("razorpay_event_id", eventId);

    if (markFailErr) {
      console.error("[Razorpay Webhook] Failed to record failure status:", markFailErr.message);
    }

    throw err;
  }
}
