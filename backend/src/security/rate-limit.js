"use strict";
const { digest } = require("./passwords");
const { fail } = require("./validation");
function createRateLimiter(prisma, scope, maximum, minutes = 15) {
  return async (request, response, next) => {
    try {
      const duration = minutes * 60000;
      const now = Date.now();
      const windowStart = new Date(Math.floor(now / duration) * duration);
      const key = `${scope}:${windowStart.getTime()}:${digest(request.ip || "unknown")}`;
      const bucket = await prisma.rateLimitBucket.upsert({
        where: { key }, create: { key, windowStart, count: 1 }, update: { count: { increment: 1 } },
      });
      if (bucket.count > maximum) { response.set("Retry-After", String(Math.ceil((windowStart.getTime() + duration - now) / 1000))); fail(429, "Too many requests. Try again later.", "RATE_LIMITED"); }
      next();
    } catch (error) { next(error); }
  };
}
module.exports = { createRateLimiter };
