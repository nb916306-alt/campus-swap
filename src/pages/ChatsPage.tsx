import { MessageCircle } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { UserAvatar } from '@/components/auth/UserAvatar'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { ProductImage } from '@/components/marketplace/ProductImage'
import { formatSupabaseError } from '@/lib/error-formatting'
import { fetchUserChats } from '@/lib/chats'
import type { ChatThread } from '@/types/marketplace'

interface ChatsPageProps {
  currentUserId: string
  campusShortName: string
  refreshTrigger: number
  onSelectChat: (chat: ChatThread) => void
  onUnreadSynced?: (totalUnread: number) => void
  onBrowseDiscover: () => void
}

function formatThreadTime(isoDate: string | null): string {
  if (!isoDate) return ''
  const ts = Date.parse(isoDate)
  if (Number.isNaN(ts)) return ''
  const diffSeconds = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSeconds < 60) return 'Just now'
  const diffMinutes = Math.floor(diffSeconds / 60)
  if (diffMinutes < 60) return `${diffMinutes}m`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return `${diffDays}d`
  return new Date(ts).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  })
}

export function ChatsPage({
  currentUserId,
  campusShortName,
  refreshTrigger,
  onSelectChat,
  onUnreadSynced,
  onBrowseDiscover,
}: ChatsPageProps) {
  const [threads, setThreads] = useState<ChatThread[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [manualRetry, setManualRetry] = useState(0)

  const loadThreads = useCallback(async () => {
    setErrorMsg(null)
    const res = await fetchUserChats(currentUserId)
    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
    } else {
      setThreads(res.data)
      onUnreadSynced?.(res.totalUnread)
    }
    setLoading(false)
  }, [currentUserId, onUnreadSynced])

  useEffect(() => {
    void loadThreads()
  }, [loadThreads, refreshTrigger, manualRetry])

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 overflow-x-clip">
      <div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[var(--cs-ink)] sm:text-[32px]">
          Chats
        </h1>
        <p className="mt-0.5 text-sm text-[var(--cs-ink-muted)]">
          Private buyer &amp; seller meetup threads · {campusShortName}
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
        >
          <span className="min-w-0 break-words">{errorMsg}</span>
          <GlassButton
            material="clear"
            size="sm"
            pull={false}
            onClick={() => {
              setLoading(true)
              setManualRetry((c) => c + 1)
            }}
          >
            Retry
          </GlassButton>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col gap-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)]"
            />
          ))}
        </div>
      ) : threads.length === 0 ? (
        <div className="rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-7 text-center shadow-[var(--cs-shadow-card)]">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[var(--cs-accent-soft)] text-[var(--cs-accent)]">
            <MessageCircle className="size-6" />
          </div>
          <h2 className="mt-3 text-base font-bold text-[var(--cs-ink)]">
            No conversations yet
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[var(--cs-ink-muted)]">
            Open any item on Discover and tap Message Seller to ask questions or set up a campus meetup.
          </p>
          <div className="mt-4 flex justify-center">
            <GlassButton
              material="tinted"
              size="md"
              className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
              onClick={onBrowseDiscover}
            >
              Browse Discover
            </GlassButton>
          </div>
        </div>
      ) : (
        <div className="flex w-full min-w-0 flex-col gap-2.5">
          {threads.map((thread) => {
            const timeLabel = formatThreadTime(
              thread.lastMessageAt ?? thread.updatedAt ?? thread.createdAt,
            )
            const hasUnread = thread.unreadCount > 0

            return (
              <button
                key={thread.id}
                type="button"
                onClick={() => onSelectChat(thread)}
                className="relative flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-3 text-left shadow-[var(--cs-shadow-card)] transition-transform active:scale-[0.99] sm:p-3.5"
              >
                {/* Other participant photo (48x48) */}
                <UserAvatar
                  src={thread.otherUser.avatarUrl}
                  name={thread.otherUser.fullName}
                  className="h-12 w-12 shrink-0 text-sm"
                />

                {/* Middle: Name + listing title + last message */}
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-bold text-[var(--cs-ink)]">
                      {thread.otherUser.fullName}
                    </span>
                    <span
                      className={`shrink-0 text-[11px] tabular-nums ${
                        hasUnread
                          ? 'font-semibold text-[var(--cs-accent)]'
                          : 'font-medium text-[var(--cs-ink-muted)]'
                      }`}
                    >
                      {timeLabel}
                    </span>
                  </div>

                  <p className="mt-0.5 truncate text-xs font-semibold text-[var(--cs-campus-indigo)]">
                    {thread.listing?.title ?? 'Campus listing'}
                  </p>

                  <div className="mt-0.5 flex min-w-0 items-center justify-between gap-2">
                    <p
                      className={`cs-emoji-text min-w-0 flex-1 truncate text-xs ${
                        hasUnread
                          ? 'font-semibold text-[var(--cs-ink)]'
                          : 'text-[var(--cs-ink-muted)]'
                      }`}
                    >
                      {thread.lastMessage ?? 'No messages yet — tap to start chatting'}
                    </p>

                    {hasUnread && (
                      <span
                        aria-label={`${thread.unreadCount} unread`}
                        className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--cs-accent)] px-1.5 text-[11px] font-bold tabular-nums text-[var(--cs-accent-on)]"
                      >
                        {thread.unreadCount > 99 ? '99+' : thread.unreadCount}
                      </span>
                    )}
                  </div>
                </div>

                {/* Listing thumbnail (44x44) */}
                {thread.listing && (
                  <ProductImage
                    src={thread.listing.imageUrl}
                    alt={thread.listing.title}
                    category={thread.listing.category}
                    compact
                    className="h-11 w-11 aspect-square shrink-0 rounded-xl"
                  />
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
