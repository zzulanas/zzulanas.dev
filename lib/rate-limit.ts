// Fixed-window counter held in memory. On Vercel each running instance has its
// own copy, so this slows down one noisy visitor or one warm instance. The hard
// spending cap has to live outside the app (Anthropic Console, Vercel Firewall).
export function createRateLimiter({
  limit,
  windowMs,
  maxKeys,
}: {
  limit: number;
  windowMs: number;
  maxKeys: number;
}) {
  const windows = new Map<string, { count: number; resetAt: number }>();

  // Entries are stored oldest first, so expired ones are always at the front.
  // When every entry is live and the map is full, the oldest makes room.
  function makeRoom(now: number) {
    for (const [key, { resetAt }] of windows) {
      if (resetAt > now && windows.size < maxKeys) {
        return;
      }

      windows.delete(key);
    }
  }

  // Counts one request for `key`; false means it is over the limit.
  return function take(key: string, now = Date.now()): boolean {
    const current = windows.get(key);

    if (current && current.resetAt > now) {
      if (current.count >= limit) {
        return false;
      }

      current.count += 1;
      return true;
    }

    windows.delete(key);
    makeRoom(now);
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  };
}
