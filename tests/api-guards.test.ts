import { describe, expect, it } from "vitest";
import { POST as cronPost } from "@/app/api/cron/subscriptions/route";
import { POST as profilesPost } from "@/app/api/profiles/route";
import { POST as adminActionPost } from "@/app/api/admin/profiles/[id]/action/route";
import { POST as verifyPayPost } from "@/app/api/payments/verify/route";

describe("API Route Authorization & Configuration Guards", () => {
  it("rejects unauthorized cron requests lacking valid CRON_SECRET", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token-123456";
    const req = new Request("http://localhost/api/cron/subscriptions", {
      method: "POST",
      headers: { authorization: "Bearer wrong-token" },
    });
    const res = await cronPost(req);
    expect(res.status).toBe(401);
  });

  it("fails closed when database is unconfigured on protected endpoints", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const pRes = await profilesPost(
      new Request("http://localhost/api/profiles", { method: "POST", body: "{}" })
    );
    expect(pRes.status).toBe(503);

    const aRes = await adminActionPost(
      new Request("http://localhost/api/admin/profiles/123/action", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ id: "123" }) }
    );
    expect(aRes.status).toBe(503);

    const payRes = await verifyPayPost(
      new Request("http://localhost/api/payments/verify", {
        method: "POST",
        body: "{}",
      })
    );
    expect(payRes.status).toBe(503);
  });
});
