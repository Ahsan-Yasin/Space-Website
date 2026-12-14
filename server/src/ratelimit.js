/** In-memory sliding-window limiter, keyed by string (IP). */
export function createRateLimiter({ max = 20, windowMs = 5 * 60 * 1000, cleanupMs = 60 * 1000 } = {}) {
  const hits = new Map();

  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, list] of hits) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length) hits.set(key, fresh);
      else hits.delete(key);
    }
  }, cleanupMs);
  timer.unref();

  function middleware(onLimited) {
    return (req, res, next) => {
      const key = req.ip || 'unknown';
      const now = Date.now();
      const list = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
      if (list.length >= max) {
        hits.set(key, list);
        res.set('Retry-After', String(Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000))));
        return onLimited(req, res);
      }
      list.push(now);
      hits.set(key, list);
      next();
    };
  }

  return { middleware, stop: () => clearInterval(timer) };
}
