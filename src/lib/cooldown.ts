/** Best-effort client-side cooldown; database/server checks remain authoritative. */
export const Cooldown = {
  last: new Map<string, number>(),

  guard(key: string, minMs: number): boolean {
    const now = Date.now()
    const last = this.last.get(key) ?? 0
    if (now - last < minMs) return false
    this.last.set(key, now)
    return true
  }
}
