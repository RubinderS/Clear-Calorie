import {Ratelimit} from '@upstash/ratelimit';
import {Redis} from '@upstash/redis';

function getRedis() {
  if (
    !process.env.UPSTASH_REDIS_REST_URL ||
    !process.env.UPSTASH_REDIS_REST_TOKEN
  ) {
    return null;
  }

  return new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });
}

const redis = getRedis();

const noOpRateLimit = {
  limit: async () => ({
    success: true,
    limit: 0,
    reset: 0,
    remaining: 0,
  }),
};

export const authRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, '15 m'),
      analytics: true,
      prefix: '@upstash/ratelimit/auth',
    })
  : noOpRateLimit;

export const aiRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(20, '10 m'),
      analytics: true,
      prefix: '@upstash/ratelimit/ai',
    })
  : noOpRateLimit;

// Each chat message can make several AI calls, so it gets its own budget.
export const chatRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(30, '10 m'),
      analytics: true,
      prefix: '@upstash/ratelimit/chat',
    })
  : noOpRateLimit;

// MCP clients make several lookups per question, so the budget is generous.
export const mcpRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(300, '10 m'),
      analytics: true,
      prefix: '@upstash/ratelimit/mcp',
    })
  : noOpRateLimit;

export async function rateLimitByIp(
  request: Request,
  limiter: Ratelimit | typeof noOpRateLimit = authRateLimit,
) {
  const forwardedFor = request.headers.get('x-forwarded-for');
  const ip = forwardedFor?.split(',')[0]?.trim() ?? 'unknown';
  return rateLimitByKey(`ip:${ip}`, limiter);
}

export async function rateLimitByKey(
  identifier: string,
  limiter: Ratelimit | typeof noOpRateLimit,
) {
  const {success, limit, reset, remaining} = await limiter.limit(identifier);

  return {
    success,
    limit,
    reset,
    remaining,
    headers: {
      'X-RateLimit-Limit': limit.toString(),
      'X-RateLimit-Remaining': remaining.toString(),
      'X-RateLimit-Reset': reset.toString(),
    },
  };
}
