import { ArrowLeft, Loader2, ShieldOff, UserCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { UserAvatar } from '@/components/auth/UserAvatar'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { formatSupabaseError } from '@/lib/error-formatting'
import { fetchBlockedUsers, unblockUser } from '@/lib/moderation'
import type { BlockedUserRecord } from '@/types/marketplace'

interface BlockedUsersPanelProps {
  currentUserId: string
  onBack: () => void
  onUnblocked?: () => void
}

function formatBlockedDate(isoDate: string): string {
  const ts = Date.parse(isoDate)
  if (Number.isNaN(ts)) return ''
  return new Date(ts).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function BlockedUsersPanel({
  currentUserId,
  onBack,
  onUnblocked,
}: BlockedUsersPanelProps) {
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [unblockingId, setUnblockingId] = useState<string | null>(null)

  const loadBlocked = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    const res = await fetchBlockedUsers(currentUserId)
    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
    } else {
      setBlockedUsers(res.data)
    }
    setLoading(false)
  }, [currentUserId])

  useEffect(() => {
    void loadBlocked()
  }, [loadBlocked])

  const handleUnblock = async (record: BlockedUserRecord) => {
    setUnblockingId(record.blockedId)
    setErrorMsg(null)
    const res = await unblockUser(currentUserId, record.blockedId)
    setUnblockingId(null)
    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
      return
    }
    setBlockedUsers((prev) => prev.filter((item) => item.blockedId !== record.blockedId))
    onUnblocked?.()
  }

  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-5 shadow-[var(--cs-shadow-card)] sm:p-6">
      <div className="flex items-center gap-3">
        <GlassButton
          material="clear"
          size="sm"
          pull={false}
          icon={<ArrowLeft />}
          aria-label="Back to Profile"
          className="h-9 w-9 shrink-0 !px-0"
          onClick={onBack}
        />
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-[var(--cs-ink)]">
            Blocked Users
          </h1>
          <p className="text-xs text-[var(--cs-ink-muted)]">
            Users you blocked cannot message you or appear in your Discover feed
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
        >
          <span className="min-w-0 break-words">{errorMsg}</span>
          <GlassButton material="clear" size="sm" pull={false} onClick={() => void loadBlocked()}>
            Retry
          </GlassButton>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col gap-2.5">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)]"
            />
          ))}
        </div>
      ) : blockedUsers.length === 0 ? (
        <div className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-7 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-[var(--cs-surface)] text-[var(--cs-ink-muted)] shadow-xs">
            <UserCheck className="size-5" />
          </div>
          <p className="mt-3 text-sm font-semibold text-[var(--cs-ink)]">
            No blocked users
          </p>
          <p className="mt-1 text-xs text-[var(--cs-ink-muted)]">
            If you block a student from a listing or chat, they will appear here so you can unblock them anytime.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {blockedUsers.map((entry) => {
            const isBusy = unblockingId === entry.blockedId
            const subtitle = [
              entry.department,
              entry.semester ? `Sem ${entry.semester}` : null,
              entry.createdAt ? `Blocked ${formatBlockedDate(entry.createdAt)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')

            return (
              <div
                key={entry.id}
                className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar src={entry.avatarUrl} name={entry.fullName} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--cs-ink)]">
                      {entry.fullName}
                    </p>
                    {subtitle && (
                      <p className="truncate text-xs text-[var(--cs-ink-muted)]">
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>

                <GlassButton
                  material="clear"
                  size="sm"
                  pull={false}
                  disabled={isBusy}
                  icon={
                    isBusy ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <ShieldOff />
                    )
                  }
                  onClick={() => void handleUnblock(entry)}
                >
                  {isBusy ? 'Unblocking...' : 'Unblock'}
                </GlassButton>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
