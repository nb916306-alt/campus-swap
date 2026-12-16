/** Simple client-side cooldown to reduce rapid submissions.
 * Wrap call sites with `await Cooldown.wait(ms)` – this is *not* a replacement
 * for database/server-side guards but adds a friendly UX guard.
 */
export const Cooldown = {
  /** Resolve until the next allowed slot. */
  async wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  },
  /** Global last-allowed timestamp per key. */
  last: new Map<string, number>(),

  /** Call before a submit-heavy action. */
  async guard(key: string, minMs: number): Promise<{ allowed: boolean; waitMs: number }> {
    const now = Date.now()
    const last = this.last.get(key) ?? 0
    const waitMs = Math.max(0, minMs - (now - last))
    if (waitMs > 0) await this.wait(waitMs)
    if (Date.now() - (this.last.get(key) ?? 0) >= minMs) {
      this.last.set(key, Date.now())
      return { allowed: true, waitMs: 0 }
    }
    // Should not reach here because wait() covers it, but stay safe
    return { allowed: false, waitMs: minMs }
  },
}
