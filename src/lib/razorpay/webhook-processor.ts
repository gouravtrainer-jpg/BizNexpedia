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
        error_description?: string;
        notes?: Record<string, string>;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
      };
    };
  };
}

export type WebhookClaimOutcome =
  | "claimed"
  | "reclaimed"
  | "already_processed"
  | "in_progress";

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
  const refundEntity = payload.payload?.refund?.entity;

  try {
    if (eventType === "payment.captured" && paymentEntity?.order_id) {
      const { error } = await admin.rpc("process_razorpay_payment_captured", {
        p_order_id: paymentEntity.order_id,
        p_payment_id: paymentEntity.id ?? null,
        p_method: paymentEntity.method ?? null,
        p_amount_paise: typeof paymentEntity.amount === "number" ? paymentEntity.amount : null,
        p_currency: paymentEntity.currency ?? null,
      });
      if (error) {
        throw new Error(`Payment capture settlement failed: ${error.message}`);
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
      }
    } else if (eventType === "refund.processed" && refundEntity?.payment_id) {
      const { error } = await admin.rpc("process_razorpay_payment_refunded", {
        p_payment_id: refundEntity.payment_id,
        p_refund_id: refundEntity.id ?? null,
        p_refund_amount_paise:
          typeof refundEntity.amount === "number" ? refundEntity.amount : null,
      });
      if (error) {
        throw new Error(`Payment refund settlement failed: ${error.message}`);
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
