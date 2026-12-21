import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/utils";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, BucketEntry>();

function checkMemoryFallback(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const safeLimit = Math.max(1, maxRequests);
  const safeWindowMs = Math.max(1000, windowMs);
  const current = memoryBuckets.get(key);

  if (!current || now >= current.resetAt) {
    memoryBuckets.set(key, { count: 1, resetAt: now + safeWindowMs });
    if (memoryBuckets.size > 5000) {
      for (const [k, v] of memoryBuckets.entries()) {
        if (now >= v.resetAt) memoryBuckets.delete(k);
      }
    }
    return {
      allowed: true,
      remaining: Math.max(0, safeLimit - 1),
      retryAfterSeconds: Math.ceil(safeWindowMs / 1000),
    };
  }

  if (current.count >= safeLimit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, safeLimit - current.count),
    retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
  };
}

async function checkUpstashRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const baseUrl = url.replace(/\/+$/, "");
  const redisKey = `biznex:rl:${key}`;
  const safeWindowMs = Math.max(1000, Math.round(windowMs));

  try {
    const res = await fetch(`${baseUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["SET", redisKey, "0", "PX", String(safeWindowMs), "NX"],
        ["INCR", redisKey],
        ["PTTL", redisKey],
      ]),
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });

    if (!res.ok) {
      console.error("[rate-limit] Upstash REST returned non-OK status:", res.status);
      return null;
    }

    const payload = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    const count = Number(payload?.[1]?.result);
    const pttlRaw = Number(payload?.[2]?.result);
    if (!Number.isFinite(count)) {
      return null;
    }

    const pttlMs = Number.isFinite(pttlRaw) && pttlRaw > 0 ? pttlRaw : safeWindowMs;
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: Math.max(1, Math.ceil(pttlMs / 1000)),
    };
  } catch (err) {
    console.error(
      "[rate-limit] Upstash Redis error:",
      err instanceof Error ? err.message : "unknown"
    );
    return null;
  }
}

async function checkSupabaseRpcRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult | null> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  try {
    const admin = createAdminClient();
    if (!admin || typeof admin.rpc !== "function") {
      return null;
    }

    const { data, error } = await admin.rpc("consume_rate_limit", {
      p_key: key,
      p_max_requests: Math.max(1, Math.floor(maxRequests)),
      p_window_ms: Math.max(1000, Math.floor(windowMs)),
    });

    if (error || !data) {
      if (error) {
        console.error("[rate-limit] Supabase consume_rate_limit failed:", error.message);
      }
      return null;
    }

    const row = (Array.isArray(data) ? data[0] : data) as
      | {
          allowed?: boolean;
          remaining?: number;
          retry_after_seconds?: number;
        }
      | undefined;

    if (!row || typeof row.allowed !== "boolean") {
      return null;
    }

    return {
      allowed: row.allowed,
      remaining: Math.max(0, Number(row.remaining ?? 0)),
      retryAfterSeconds: Math.max(1, Number(row.retry_after_seconds ?? 1)),
    };
  } catch (err) {
    console.error(
      "[rate-limit] Supabase RPC rate-limit exception:",
      err instanceof Error ? err.message : "unknown"
    );
    return null;
  }
}

/**
 * Distributed serverless rate limiter.
 * Priority:
 *  1. Upstash Redis REST pipeline (when UPSTASH_REDIS_REST_URL + TOKEN are configured)
 *  2. Supabase PostgreSQL atomic `consume_rate_limit` RPC (built-in distributed default)
 *  3. Process-local bounded fallback (for unconfigured local dev / unit tests)
 */
export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const upstashResult = await checkUpstashRateLimit(key, maxRequests, windowMs);
  if (upstashResult) return upstashResult;

  const dbResult = await checkSupabaseRpcRateLimit(key, maxRequests, windowMs);
  if (dbResult) return dbResult;

  return checkMemoryFallback(key, maxRequests, windowMs);
}

export function clearRateLimitFallbackForTests(): void {
  memoryBuckets.clear();
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}
