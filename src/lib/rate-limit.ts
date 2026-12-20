import "server-only";

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const limiters = new Map<string, Ratelimit>();

export async function enforceRateLimit(
  key: string,
  prefix: string,
  limit: number,
  window: `${number} s` | `${number} m` | `${number} h`,
) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    throw new Error("خدمة الحد من الطلبات غير مهيأة. أضف مفاتيح Upstash Redis قبل تشغيل هذه العملية.");
  }
  let limiter = limiters.get(prefix);
  if (!limiter) {
    limiter = new Ratelimit({
      redis: Redis.fromEnv(),
      limiter: Ratelimit.slidingWindow(limit, window),
      prefix: `studyai-admin:${prefix}`,
    });
    limiters.set(prefix, limiter);
  }
  const result = await limiter.limit(key);
  if (!result.success) throw new Error("تم تجاوز حد الطلبات مؤقتاً. حاول مجدداً بعد قليل.");
}
