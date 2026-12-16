/** Lightweight placeholder used while a lazy route is loading. */
export function RouteSkeleton() {
  return (
    <main className="mx-auto w-full max-w-5xl min-w-0 animate-pulse overflow-x-clip px-3.5 pt-2 pb-28 sm:px-5" aria-hidden>
      <section className="min-w-0 rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 shadow-[var(--cs-shadow-card)] sm:p-6">
        <div className="h-6 w-40 rounded-lg bg-[var(--cs-surface-muted)]" />
        <div className="mt-2 h-3 w-64 max-w-full rounded bg-[var(--cs-surface-muted)]" />
        <div className="mt-6 flex flex-col gap-2">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="rounded-2xl border border-[var(--cs-border)] p-3.5">
              <div className="h-4 w-2/5 rounded bg-[var(--cs-surface-muted)]" />
              <div className="mt-2 h-3 w-4/5 rounded bg-[var(--cs-surface-muted)]" />
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
