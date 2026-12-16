import { ArrowLeft, Bell, CheckCheck, ExternalLink } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { fetchNotifications, markAllNotificationsRead, markNotificationRead, subscribeToNotifications, type AppNotification } from '@/lib/notifications'

interface NotificationsPageProps {
  onBack: () => void
  onOpenLink: (link: string) => void
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function NotificationsPage({ onBack, onOpenLink }: NotificationsPageProps) {
  const [items, setItems] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const result = await fetchNotifications()
    setItems(result.data)
    setError(result.error)
    setLoading(false)
  }, [])

  useEffect(() => {
    let live = true
    const refresh = async () => {
      const result = await fetchNotifications()
      if (!live) return
      setItems(result.data)
      setError(result.error)
      setLoading(false)
    }
    void refresh()

    let unsubscribe: () => void = () => undefined
    try {
      unsubscribe = subscribeToNotifications(() => { void refresh() })
    } catch {
      // Realtime is optional; the list still works from the initial fetch.
    }
    return () => {
      live = false
      try {
        unsubscribe()
      } catch {
        // Leaving the screen must never throw.
      }
    }
  }, [])

  const open = async (item: AppNotification) => {
    if (!item.readAt) {
      const err = await markNotificationRead(item.id)
      if (err) { setError(err); return }
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry))
    }
    if (item.link) onOpenLink(item.link)
  }

  const markAll = async () => {
    setWorking(true)
    const err = await markAllNotificationsRead()
    setError(err)
    if (!err) setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })))
    setWorking(false)
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 overflow-x-clip px-3.5 pt-2 pb-28 sm:px-5">
      <section className="min-w-0 rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 shadow-[var(--cs-shadow-card)] sm:p-6">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <GlassButton material="clear" size="sm" pull={false} icon={<ArrowLeft />} aria-label="Back" onClick={onBack} />
            <div className="min-w-0"><h1 className="truncate text-xl font-bold text-[var(--cs-ink)]">Notifications</h1><p className="text-xs text-[var(--cs-ink-muted)]">Updates about your CampusSwap activity</p></div>
          </div>
          <GlassButton material="clear" size="sm" pull={false} icon={<CheckCheck />} disabled={working || loading || Boolean(error) || !items.some((item) => !item.readAt)} onClick={() => void markAll()}>Mark all as read</GlassButton>
        </div>

        {error ? (
          <div role="alert" className="mt-4 rounded-2xl border border-[var(--cs-warning-border)] bg-[var(--cs-warning-soft)] p-4 text-sm text-[var(--cs-warning-ink)]">
            <p className="font-semibold">Could not load notifications</p>
            <p className="mt-1">{error}</p>
            <button type="button" className="mt-3 rounded-full border border-current/20 px-3 py-1.5 font-semibold" onClick={() => void load()}>
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="mt-4 flex animate-pulse flex-col gap-2" aria-hidden>
            {[0, 1, 2].map((row) => (
              <div key={row} className="rounded-2xl border border-[var(--cs-border)] p-3.5">
                <div className="h-4 w-2/5 rounded bg-[var(--cs-surface-muted)]" />
                <div className="mt-2 h-3 w-4/5 rounded bg-[var(--cs-surface-muted)]" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-[var(--cs-surface-muted)] text-[var(--cs-ink-muted)]"><Bell /></span>
            <p className="text-sm font-semibold text-[var(--cs-ink)]">You&apos;re all caught up</p>
          </div>
        ) : (
          <div className="mt-4 flex min-w-0 flex-col gap-2">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void open(item)}
                className={`flex min-w-0 items-start gap-3 rounded-2xl border p-3.5 text-left transition-opacity hover:opacity-80 ${item.readAt ? 'border-[var(--cs-border)] bg-[var(--cs-surface)]' : 'border-[var(--cs-accent)]/35 bg-[var(--cs-surface-muted)]'}`}
              >
                <span className="mt-1 flex size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.readAt ? 'transparent' : 'var(--cs-accent)' }} />
                <span className="min-w-0 flex-1">
                  <span className="cs-emoji-text block break-words text-sm font-semibold text-[var(--cs-ink)]">{item.title}</span>
                  <span className="cs-emoji-text mt-1 block break-words text-sm text-[var(--cs-ink-muted)]">{item.body}</span>
                  <span className="mt-2 block text-[11px] text-[var(--cs-ink-muted)]">{formatTime(item.createdAt)}</span>
                </span>
                {item.link && <ExternalLink className="mt-1 size-4 shrink-0 text-[var(--cs-ink-muted)]" />}
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
