import { motion } from 'framer-motion'
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Loader2,
  MapPin,
  MoreVertical,
  RotateCcw,
  Send,
  ShieldOff,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { UserAvatar } from '@/components/auth/UserAvatar'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { ProductImage } from '@/components/marketplace/ProductImage'
import { ConfirmBlockDialog } from '@/components/moderation/ConfirmBlockDialog'
import {
  fetchChatMessages,
  markChatMessagesAsRead,
  MAX_CHAT_MESSAGE_LENGTH,
  sendChatMessage,
  subscribeToChatMessages,
} from '@/lib/chats'
import { blockUser, getPairBlockStatus, unblockUser } from '@/lib/moderation'
import type { ChatListingSummary, ChatMessage, ChatThread } from '@/types/marketplace'

interface ChatScreenProps {
  chat: ChatThread
  currentUserId: string
  onBack: () => void
  onReadUpdated?: () => void
  onThreadActivity?: (chatId: string, lastMessage: string, lastMessageAt: string) => void
  onBlockStatusChanged?: () => void
}

function formatListingPrice(listing: ChatListingSummary): string {
  if (listing.listingType === 'free') return 'Free'
  if (listing.listingType === 'exchange') {
    return listing.priceInr > 0
      ? `Swap · ₹${listing.priceInr.toLocaleString('en-IN')}`
      : 'Exchange'
  }
  return `₹${listing.priceInr.toLocaleString('en-IN')}`
}

function formatMessageTime(isoDate: string): string {
  const ts = Date.parse(isoDate)
  if (Number.isNaN(ts)) return ''
  return new Date(ts).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function getDateKey(isoDate: string): string {
  const ts = Date.parse(isoDate)
  if (Number.isNaN(ts)) return ''
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

function formatDateHeading(isoDate: string): string {
  const ts = Date.parse(isoDate)
  if (Number.isNaN(ts)) return ''
  const d = new Date(ts)
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const msgDayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((todayStart - msgDayStart) / 86_400_000)

  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  })
}

const STATUS_BADGE: Record<Exclude<ChatListingSummary['status'], 'active'>, { label: string; className: string }> = {
  reserved: { label: 'Reserved', className: 'border border-[var(--cs-campus-indigo)]/25 bg-[var(--cs-indigo-soft)] text-[var(--cs-indigo-ink)]' },
  sold: { label: 'Sold', className: 'border border-[var(--cs-warning-border)] bg-[var(--cs-warning-soft)] text-[var(--cs-warning-ink)]' },
  archived: { label: 'Archived', className: 'border border-[var(--cs-border)] bg-[var(--cs-surface-chip)] text-[var(--cs-ink-secondary)]' },
}

export function ChatScreen({
  chat,
  currentUserId,
  onBack,
  onReadUpdated,
  onThreadActivity,
  onBlockStatusChanged,
}: ChatScreenProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [hasEarlier, setHasEarlier] = useState(false)
  const [loadingInitial, setLoadingInitial] = useState(true)
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [retryCounter, setRetryCounter] = useState(0)
  const [iBlocked, setIBlocked] = useState(false)
  const [blockedMe, setBlockedMe] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmBlockOpen, setConfirmBlockOpen] = useState(false)
  const [blockBusy, setBlockBusy] = useState(false)
  const [blockError, setBlockError] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // Track visualViewport so mobile software keyboards never cover the input bar
  const [viewportBox, setViewportBox] = useState<{ height: number; offsetTop: number } | null>(null)

  const scrollerRef = useRef<HTMLDivElement>(null)
  const bottomAnchorRef = useRef<HTMLDivElement>(null)
  const pendingScrollAdjustRef = useRef<{ prevHeight: number; prevTop: number } | null>(null)
  const shouldScrollToBottomRef = useRef<'auto' | 'smooth' | null>('auto')
  const onReadUpdatedRef = useRef(onReadUpdated)
  onReadUpdatedRef.current = onReadUpdated
  const onThreadActivityRef = useRef(onThreadActivity)
  onThreadActivityRef.current = onThreadActivity

  const scrollToBottom = useCallback((behavior: ScrollBehavior) => {
    const el = scrollerRef.current
    if (!el) return
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({
      top: el.scrollHeight,
      behavior: reduced ? 'auto' : behavior,
    })
  }, [])

  const isNearBottom = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return true
    return el.scrollHeight - el.scrollTop - el.clientHeight < 140
  }, [])

  // Sync container bounds with window.visualViewport
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return

    let prevHeight = vv.height
    const syncViewport = () => {
      const nextHeight = vv.height
      setViewportBox({ height: nextHeight, offsetTop: vv.offsetTop })
      if (nextHeight < prevHeight - 40 && isNearBottom()) {
        window.requestAnimationFrame(() => scrollToBottom('auto'))
      }
      prevHeight = nextHeight
    }

    syncViewport()
    vv.addEventListener('resize', syncViewport)
    vv.addEventListener('scroll', syncViewport)
    return () => {
      vv.removeEventListener('resize', syncViewport)
      vv.removeEventListener('scroll', syncViewport)
    }
  }, [isNearBottom, scrollToBottom])

  useEffect(() => {
    let active = true
    setIBlocked(false)
    setBlockedMe(false)
    setMenuOpen(false)
    void getPairBlockStatus(chat.otherUser.id).then((res) => {
      if (!active || res.error) return
      setIBlocked(res.iBlocked)
      setBlockedMe(res.blockedMe)
    })
    return () => {
      active = false
    }
  }, [chat.otherUser.id])

  useEffect(() => {
    if (!menuOpen) return
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKey)
    }
  }, [menuOpen])

  const markIncomingAsRead = useCallback(async () => {
    const res = await markChatMessagesAsRead(chat.id, currentUserId)
    if (!res.error && res.updatedIds.length > 0) {
      const updatedSet = new Set(res.updatedIds)
      const nowIso = new Date().toISOString()
      setMessages((prev) =>
        prev.map((m) => (updatedSet.has(m.id) && !m.readAt ? { ...m, readAt: nowIso } : m)),
      )
      onReadUpdatedRef.current?.()
    }
  }, [chat.id, currentUserId])

  // Initial load of the latest 30 messages + mark unread as read
  useEffect(() => {
    let active = true
    setMessages([])
    setHasEarlier(false)
    setLoadingInitial(true)
    setLoadError(null)
    shouldScrollToBottomRef.current = 'auto'

    async function init() {
      const res = await fetchChatMessages(chat.id)
      if (!active) return
      if (res.error) {
        setLoadError(res.error)
      } else {
        setMessages(res.data)
        setHasEarlier(res.hasMore)
        shouldScrollToBottomRef.current = 'auto'
      }
      setLoadingInitial(false)
      void markIncomingAsRead()
    }

    void init()
    return () => {
      active = false
    }
  }, [chat.id, markIncomingAsRead, retryCounter])

  // Subscribe to Realtime messages for this chat_id and unsubscribe when leaving
  useEffect(() => {
    const unsubscribe = subscribeToChatMessages(chat.id, {
      onInsert: (incoming) => {
        const shouldFollow =
          incoming.senderId === currentUserId || isNearBottom()

        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) {
            return prev
          }
          // Reconcile optimistic message if Realtime arrives before HTTP response
          if (incoming.senderId === currentUserId) {
            const optimisticIdx = prev.findIndex(
              (m) =>
                m.localStatus === 'sending' &&
                m.senderId === incoming.senderId &&
                m.content === incoming.content,
            )
            if (optimisticIdx !== -1) {
              const next = [...prev]
              next[optimisticIdx] = incoming
              return next
            }
          }
          return [...prev, incoming]
        })

        onThreadActivityRef.current?.(chat.id, incoming.content, incoming.createdAt)

        if (shouldFollow) {
          shouldScrollToBottomRef.current = 'smooth'
        }

        if (incoming.senderId !== currentUserId) {
          void markIncomingAsRead()
        }
      },
      onUpdate: (updated) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? { ...m, readAt: updated.readAt } : m)),
        )
      },
    })

    return () => {
      unsubscribe()
    }
  }, [chat.id, currentUserId, isNearBottom, markIncomingAsRead])

  // Maintain scroll position when prepending earlier messages, or scroll to bottom on new ones
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (!el) return

    if (pendingScrollAdjustRef.current) {
      const { prevHeight, prevTop } = pendingScrollAdjustRef.current
      pendingScrollAdjustRef.current = null
      const delta = el.scrollHeight - prevHeight
      el.scrollTop = prevTop + Math.max(0, delta)
      return
    }

    if (shouldScrollToBottomRef.current) {
      const mode = shouldScrollToBottomRef.current
      shouldScrollToBottomRef.current = null
      scrollToBottom(mode)
    }
  }, [messages, scrollToBottom])

  const handleLoadEarlier = useCallback(async () => {
    if (loadingEarlier || !hasEarlier) return
    const oldest = messages.find((m) => !m.localStatus)
    if (!oldest) return

    const el = scrollerRef.current
    const prevHeight = el?.scrollHeight ?? 0
    const prevTop = el?.scrollTop ?? 0

    setLoadingEarlier(true)
    const res = await fetchChatMessages(chat.id, {
      createdAt: oldest.createdAt,
      id: oldest.id,
    })
    setLoadingEarlier(false)

    if (res.error) {
      setLoadError(res.error)
      return
    }

    pendingScrollAdjustRef.current = { prevHeight, prevTop }
    setHasEarlier(res.hasMore)
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id))
      const earlierUnique = res.data.filter((m) => !seen.has(m.id))
      return [...earlierUnique, ...prev]
    })
  }, [chat.id, hasEarlier, loadingEarlier, messages])

  const transmitMessage = useCallback(
    async (optimisticId: string, content: string) => {
      const res = await sendChatMessage(chat.id, currentUserId, content)
      if (res.error || !res.data) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === optimisticId
              ? {
                  ...m,
                  localStatus: 'failed',
                  localError: res.error ?? 'Could not send message.',
                }
              : m,
          ),
        )
        return
      }

      const saved = res.data
      setMessages((prev) => {
        const alreadyInsertedViaRealtime = prev.some((m) => m.id === saved.id)
        if (alreadyInsertedViaRealtime) {
          return prev.filter((m) => m.id !== optimisticId)
        }
        return prev.map((m) => (m.id === optimisticId ? saved : m))
      })
      onThreadActivityRef.current?.(chat.id, saved.content, saved.createdAt)
    },
    [chat.id, currentUserId],
  )

  const handleSend = useCallback(
    (e: FormEvent) => {
      e.preventDefault()
      if (iBlocked || blockedMe) return
      const trimmed = draft.trim()
      if (trimmed.length === 0 || trimmed.length > MAX_CHAT_MESSAGE_LENGTH) return

      const optimisticId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const optimisticMsg: ChatMessage = {
        id: optimisticId,
        chatId: chat.id,
        senderId: currentUserId,
        content: trimmed,
        createdAt: new Date().toISOString(),
        readAt: null,
        localStatus: 'sending',
      }

      setDraft('')
      shouldScrollToBottomRef.current = 'smooth'
      setMessages((prev) => [...prev, optimisticMsg])
      void transmitMessage(optimisticId, trimmed)
    },
    [blockedMe, chat.id, currentUserId, draft, iBlocked, transmitMessage],
  )

  const handleConfirmBlock = useCallback(async () => {
    setBlockBusy(true)
    setBlockError(null)
    const res = await blockUser(currentUserId, chat.otherUser.id)
    setBlockBusy(false)
    if (res.error) {
      setBlockError(res.error)
      return
    }
    setIBlocked(true)
    setConfirmBlockOpen(false)
    setMenuOpen(false)
    onBlockStatusChanged?.()
  }, [chat.otherUser.id, currentUserId, onBlockStatusChanged])

  const handleUnblock = useCallback(async () => {
    setBlockBusy(true)
    setBlockError(null)
    const res = await unblockUser(currentUserId, chat.otherUser.id)
    setBlockBusy(false)
    if (res.error) {
      setLoadError(res.error)
      return
    }
    setIBlocked(false)
    setMenuOpen(false)
    onBlockStatusChanged?.()
  }, [chat.otherUser.id, currentUserId, onBlockStatusChanged])

  const handleRetrySend = useCallback(
    (failedMsg: ChatMessage) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === failedMsg.id
            ? { ...m, localStatus: 'sending', localError: null }
            : m,
        ),
      )
      void transmitMessage(failedMsg.id, failedMsg.content)
    },
    [transmitMessage],
  )

  const otherSubtitle = [
    chat.otherUser.department,
    chat.otherUser.semester ? `Sem ${chat.otherUser.semester}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const listingStatusBadge =
    chat.listing && chat.listing.status !== 'active'
      ? STATUS_BADGE[chat.listing.status]
      : null

  const isChatBlocked = iBlocked || blockedMe
  const canSend =
    !isChatBlocked &&
    draft.trim().length > 0 &&
    draft.trim().length <= MAX_CHAT_MESSAGE_LENGTH

  return (
    <div
      style={
        viewportBox
          ? {
              height: `${viewportBox.height}px`,
              transform: `translate3d(0, ${viewportBox.offsetTop}px, 0)`,
            }
          : undefined
      }
      className="fixed inset-x-0 top-0 z-40 flex h-dvh w-full max-w-full flex-col overflow-hidden bg-[var(--cs-bg)] text-[var(--cs-ink)]"
    >
      <motion.div
        initial={{ opacity: 0, x: 14 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 10 }}
        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
        className="mx-auto flex h-full w-full max-w-3xl min-w-0 flex-col"
      >
        {/* Chat Top Header */}
        <header className="shrink-0 border-b border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] px-3 pt-[max(10px,env(safe-area-inset-top))] pb-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <GlassButton
              material="clear"
              size="sm"
              pull={false}
              icon={<ArrowLeft />}
              aria-label="Back to Chats"
              className="h-9 w-9 shrink-0 !px-0"
              onClick={onBack}
            />

            <UserAvatar
              src={chat.otherUser.avatarUrl}
              name={chat.otherUser.fullName}
              size="sm"
            />

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-bold text-[var(--cs-ink)] sm:text-base">
                {chat.otherUser.fullName}
              </h1>
              {otherSubtitle && (
                <p className="truncate text-[11px] font-medium text-[var(--cs-ink-muted)]">
                  {otherSubtitle}
                </p>
              )}
            </div>

            <div ref={menuRef} className="relative shrink-0">
              <GlassButton
                material="clear"
                size="sm"
                pull={false}
                icon={<MoreVertical />}
                aria-label="Chat options"
                aria-expanded={menuOpen}
                className="h-9 w-9 !px-0"
                onClick={() => setMenuOpen((prev) => !prev)}
              />
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-1.5 w-48 overflow-hidden rounded-2xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] p-1.5 shadow-[var(--cs-shadow-elevated)]"
                >
                  {iBlocked ? (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={blockBusy}
                      onClick={() => void handleUnblock()}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--cs-ink)] hover:bg-[var(--cs-surface-chip)] disabled:opacity-50"
                    >
                      <ShieldOff className="size-3.5 text-[var(--cs-accent)]" />
                      {blockBusy ? 'Unblocking...' : 'Unblock user'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        setBlockError(null)
                        setConfirmBlockOpen(true)
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--cs-danger-ink)] hover:bg-[var(--cs-danger-soft)]"
                    >
                      <Ban className="size-3.5" />
                      Block user
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Pinned Listing Card */}
          <div className="relative mt-2.5 flex w-full min-w-0 items-center gap-2.5 overflow-hidden rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-2">
            {chat.listing ? (
              <>
                <ProductImage
                  src={chat.listing.imageUrl}
                  alt={chat.listing.title}
                  category={chat.listing.category}
                  compact
                  className="h-11 w-11 aspect-square shrink-0 rounded-xl"
                />
                <div className="min-w-0 flex-1 overflow-hidden">
                  <p className="truncate text-xs font-semibold text-[var(--cs-ink)]">
                    {chat.listing.title}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--cs-ink-muted)]">
                    <span className="font-bold text-[var(--cs-ink)]">
                      {formatListingPrice(chat.listing)}
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-0.5 truncate">
                      <MapPin className="size-3 shrink-0 text-[var(--cs-accent)]" />
                      <span className="truncate">{chat.listing.meetupSpot}</span>
                    </span>
                  </div>
                </div>
                {listingStatusBadge && (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${listingStatusBadge.className}`}
                  >
                    {listingStatusBadge.label}
                  </span>
                )}
              </>
            ) : (
              <p className="px-1 py-1 text-xs font-medium text-[var(--cs-ink-muted)]">
                Listing details unavailable
              </p>
            )}
          </div>
        </header>

        {/* Scrollable Message Thread */}
        <div
          ref={scrollerRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4"
        >
          {hasEarlier && (
            <div className="mb-3 flex justify-center">
              <GlassButton
                material="clear"
                size="sm"
                pull={false}
                disabled={loadingEarlier}
                icon={loadingEarlier ? <Loader2 className="animate-spin" /> : undefined}
                onClick={handleLoadEarlier}
              >
                {loadingEarlier ? 'Loading earlier...' : 'Load earlier messages'}
              </GlassButton>
            </div>
          )}

          {loadError && (
            <div
              role="alert"
              className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
            >
              <span className="min-w-0 break-words">{loadError}</span>
              <GlassButton
                material="clear"
                size="sm"
                pull={false}
                onClick={() => setRetryCounter((c) => c + 1)}
              >
                Retry
              </GlassButton>
            </div>
          )}

          {loadingInitial ? (
            <div className="flex flex-col gap-2.5 py-2">
              <div className="h-10 w-48 animate-pulse rounded-2xl bg-[var(--cs-surface)]" />
              <div className="ml-auto h-10 w-52 animate-pulse rounded-2xl bg-[var(--cs-surface-chip)]" />
              <div className="h-12 w-60 animate-pulse rounded-2xl bg-[var(--cs-surface)]" />
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto my-8 max-w-sm rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-5 text-center shadow-[var(--cs-shadow-card)]">
              <p className="text-sm font-semibold text-[var(--cs-ink)]">
                Say hello to {chat.otherUser.fullName}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--cs-ink-muted)]">
                Ask about item condition, negotiate a campus swap, or confirm a meetup
                {chat.listing?.meetupSpot ? ` near ${chat.listing.meetupSpot}` : ''}.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {messages.map((msg, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : null
                const showDate =
                  !prev || getDateKey(prev.createdAt) !== getDateKey(msg.createdAt)
                const isMine = msg.senderId === currentUserId
                const isFailed = msg.localStatus === 'failed'
                const isSending = msg.localStatus === 'sending'

                return (
                  <div key={msg.id} className="flex min-w-0 flex-col">
                    {showDate && (
                      <div className="my-2 flex justify-center">
                        <span className="rounded-full bg-[var(--cs-surface-chip)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--cs-ink-muted)]">
                          {formatDateHeading(msg.createdAt)}
                        </span>
                      </div>
                    )}

                    <div
                      className={`flex min-w-0 flex-col ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`cs-emoji-text max-w-[82%] rounded-2xl px-3.5 py-2 text-[14px] leading-snug break-words whitespace-pre-wrap sm:max-w-[72%] ${
                          isMine
                            ? isFailed
                              ? 'rounded-br-sm border border-[var(--cs-danger-border)] bg-[var(--cs-danger)] text-[var(--cs-danger-on)]'
                              : `rounded-br-sm bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)] ${
                                  isSending ? 'opacity-75' : 'opacity-100'
                                }`
                            : 'rounded-bl-sm border border-[var(--cs-border)] bg-[var(--cs-surface)] text-[var(--cs-ink)] shadow-[var(--cs-shadow-card)]'
                        }`}
                      >
                        {msg.content}
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] font-medium text-[var(--cs-ink-muted)]">
                        <span>{formatMessageTime(msg.createdAt)}</span>
                        {isMine && isSending && <span>· Sending</span>}
                        {isMine && !isSending && !isFailed && msg.readAt && (
                          <span className="text-[var(--cs-campus-indigo)]">· Read</span>
                        )}
                        {isMine && isFailed && (
                          <span className="inline-flex items-center gap-1 text-[var(--cs-danger)]">
                            <AlertCircle className="size-3" />
                            <span>Failed</span>
                            <button
                              type="button"
                              onClick={() => handleRetrySend(msg)}
                              className="inline-flex items-center gap-0.5 font-semibold text-[var(--cs-accent)] underline underline-offset-2"
                            >
                              <RotateCcw className="size-2.5" />
                              Retry
                            </button>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
              <div ref={bottomAnchorRef} />
            </div>
          )}
        </div>

        {/* Message Input Bar */}
        <footer className="shrink-0 border-t border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] px-3 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-4">
          {iBlocked ? (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--cs-danger-ink)]">
              <span>You blocked this user</span>
              <button
                type="button"
                disabled={blockBusy}
                onClick={() => void handleUnblock()}
                className="shrink-0 rounded-full bg-[var(--cs-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cs-ink)] shadow-xs disabled:opacity-50"
              >
                {blockBusy ? 'Unblocking...' : 'Unblock'}
              </button>
            </div>
          ) : (
            blockedMe && (
              <div className="mb-2.5 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] px-3.5 py-2 text-center text-xs font-medium text-[var(--cs-ink-muted)]">
                Messaging is unavailable because this user blocked you.
              </div>
            )
          )}
          {!isChatBlocked && draft.length >= 850 && (
            <p
              className={`mb-1 text-right text-[11px] font-medium tabular-nums ${
                draft.length > MAX_CHAT_MESSAGE_LENGTH ? 'text-[var(--cs-danger)]' : 'text-[var(--cs-ink-muted)]'
              }`}
            >
              {draft.length}/{MAX_CHAT_MESSAGE_LENGTH}
            </p>
          )}
          <form onSubmit={handleSend} className="flex min-w-0 items-center gap-2">
            <GlassInput
              size="lg"
              clearable={false}
              disabled={isChatBlocked}
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              aria-label="Write a message"
              placeholder={isChatBlocked ? 'Messaging disabled' : 'Write a message...'}
              value={draft}
              onValueChange={setDraft}
              inputClassName="cs-emoji-text"
              onFocus={() => {
                window.setTimeout(() => scrollToBottom('smooth'), 120)
              }}
              className="w-full min-w-0 flex-1"
            />
            <GlassButton
              type="submit"
              material="tinted"
              size="lg"
              pull={false}
              disabled={!canSend}
              icon={<Send />}
              aria-label="Send message"
              className="h-12 w-12 shrink-0 !px-0 bg-[var(--cs-accent)] text-[var(--cs-accent-on)] disabled:opacity-45"
            />
          </form>
        </footer>
      </motion.div>

      <ConfirmBlockDialog
        open={confirmBlockOpen}
        userName={chat.otherUser.fullName}
        busy={blockBusy}
        errorMsg={blockError}
        onCancel={() => {
          if (!blockBusy) {
            setConfirmBlockOpen(false)
            setBlockError(null)
          }
        }}
        onConfirm={() => void handleConfirmBlock()}
      />
    </div>
  )
}
