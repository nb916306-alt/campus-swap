import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { ProductImage } from '@/components/marketplace/ProductImage'
import { formatSupabaseError } from '@/lib/error-formatting'
import { useAuth } from '@/context/AuthContext'
import {
  checkIsAdmin,
  fetchAdminDashboardData,
  getReportReasonLabel,
  MAX_REMOVAL_REASON_LENGTH,
  moderateListingFromReport,
  updateReportStatus,
} from '@/lib/moderation'
import type { AdminDashboardCounts, ListingReport, ReportStatus } from '@/types/marketplace'

interface AdminDashboardPageProps {
  onBack: () => void
  onListingModerated?: () => void
}

const FILTER_TABS: { value: ReportStatus; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
]

const REPORT_STATUS_BADGE: Record<ReportStatus, { label: string; className: string }> = {
  open: {
    label: 'Open',
    className:
      'border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] text-[var(--cs-danger-ink)]',
  },
  reviewing: {
    label: 'Reviewing',
    className:
      'border border-[var(--cs-warning-border)] bg-[var(--cs-warning-soft)] text-[var(--cs-warning-ink)]',
  },
  resolved: {
    label: 'Resolved',
    className:
      'border border-[var(--cs-success-border)] bg-[var(--cs-success-soft)] text-[var(--cs-success-ink)]',
  },
  dismissed: {
    label: 'Dismissed',
    className:
      'border border-[var(--cs-border)] bg-[var(--cs-surface-chip)] text-[var(--cs-ink-secondary)]',
  },
}

function formatReportTime(isoDate: string): string {
  const ts = Date.parse(isoDate)
  if (Number.isNaN(ts)) return ''
  return new Date(ts).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function AdminDashboardPage({
  onBack,
  onListingModerated,
}: AdminDashboardPageProps) {
  const { user, isConfigured } = useAuth()
  const [verifying, setVerifying] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [counts, setCounts] = useState<AdminDashboardCounts>({
    openReports: 0,
    removedListings: 0,
  })
  const [reports, setReports] = useState<ListingReport[]>([])
  const [statusTab, setStatusTab] = useState<ReportStatus>('open')
  const [busyReportId, setBusyReportId] = useState<string | null>(null)

  // Removal reason sheet state
  const [removeTarget, setRemoveTarget] = useState<ListingReport | null>(null)
  const [removalReason, setRemovalReason] = useState('')
  const [removalError, setRemovalError] = useState<string | null>(null)
  const [modalAnimating, setModalAnimating] = useState(false)

  const loadDashboard = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }
    setErrorMsg(null)

    const res = await fetchAdminDashboardData()
    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
    } else {
      setCounts(res.counts)
      setReports(res.reports)
    }

    setLoading(false)
    setRefreshing(false)
  }, [])

  const verifyAndLoad = useCallback(async () => {
    if (!user || !isConfigured) {
      setIsAdmin(false)
      setVerifying(false)
      setLoading(false)
      return
    }
    setVerifying(true)
    setVerifyError(null)
    const adminRes = await checkIsAdmin()
    if (adminRes.error) {
      setVerifyError(formatSupabaseError(adminRes.error))
      setIsAdmin(false)
      setVerifying(false)
      setLoading(false)
      return
    }
    setIsAdmin(adminRes.isAdmin)
    setVerifying(false)
    if (adminRes.isAdmin) {
      await loadDashboard(false)
    } else {
      setLoading(false)
    }
  }, [isConfigured, loadDashboard, user])

  useEffect(() => {
    void verifyAndLoad()
  }, [verifyAndLoad])

  const filteredReports = useMemo(
    () => reports.filter((r) => r.status === statusTab),
    [reports, statusTab],
  )

  const handleStatusUpdate = async (report: ListingReport, nextStatus: ReportStatus) => {
    if (!user) return
    setBusyReportId(report.id)
    setErrorMsg(null)
    const res = await updateReportStatus({
      reportId: report.id,
      adminUserId: user.id,
      status: nextStatus,
    })
    setBusyReportId(null)

    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
      return
    }

    setReports((prev) =>
      prev.map((r) =>
        r.id === report.id
          ? {
              ...r,
              status: nextStatus,
              reviewedBy: user.id,
              reviewedAt: res.reviewedAt,
            }
          : r,
      ),
    )
    setCounts((prev) => {
      const wasOpen = report.status === 'open'
      const isOpen = nextStatus === 'open'
      if (wasOpen && !isOpen) {
        return { ...prev, openReports: Math.max(0, prev.openReports - 1) }
      }
      if (!wasOpen && isOpen) {
        return { ...prev, openReports: prev.openReports + 1 }
      }
      return prev
    })
  }

  const handleConfirmRemove = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !removeTarget || !removeTarget.listing) return
    const trimmed = removalReason.trim()
    if (trimmed.length < 3) {
      setRemovalError('Enter a short reason for removing this listing.')
      return
    }

    setRemovalError(null)
    setBusyReportId(removeTarget.id)
    const res = await moderateListingFromReport({
      reportId: removeTarget.id,
      listingId: removeTarget.listing.id,
      adminUserId: user.id,
      moderationStatus: 'removed',
      removedReason: trimmed,
      nextReportStatus: 'resolved',
    })
    setBusyReportId(null)

    if (res.error) {
      setRemovalError(formatSupabaseError(res.error))
      return
    }

    const targetListingId = removeTarget.listing.id
    const wasAlreadyRemoved = removeTarget.listing.moderationStatus === 'removed'
    const wasOpen = removeTarget.status === 'open'

    setReports((prev) =>
      prev.map((r) => {
        const matchesListing = r.listing?.id === targetListingId
        const isTargetReport = r.id === removeTarget.id
        if (!matchesListing && !isTargetReport) return r
        return {
          ...r,
          status: isTargetReport ? 'resolved' : r.status,
          reviewedBy: isTargetReport ? user.id : r.reviewedBy,
          reviewedAt: isTargetReport ? res.reviewedAt : r.reviewedAt,
          listing: r.listing
            ? {
                ...r.listing,
                moderationStatus: 'removed',
                removedReason: trimmed,
              }
            : null,
        }
      }),
    )
    setCounts((prev) => ({
      openReports: wasOpen ? Math.max(0, prev.openReports - 1) : prev.openReports,
      removedListings: wasAlreadyRemoved ? prev.removedListings : prev.removedListings + 1,
    }))
    setRemoveTarget(null)
    setRemovalReason('')
    onListingModerated?.()
  }

  const handleRestoreListing = async (report: ListingReport) => {
    if (!user || !report.listing) return
    setBusyReportId(report.id)
    setErrorMsg(null)

    const nextStatus: ReportStatus =
      report.status === 'open' || report.status === 'reviewing'
        ? 'resolved'
        : report.status

    const res = await moderateListingFromReport({
      reportId: report.id,
      listingId: report.listing.id,
      adminUserId: user.id,
      moderationStatus: 'active',
      removedReason: null,
      nextReportStatus: nextStatus,
    })
    setBusyReportId(null)

    if (res.error) {
      setErrorMsg(res.error)
      return
    }

    const targetListingId = report.listing.id
    const wasRemoved = report.listing.moderationStatus === 'removed'
    const wasOpen = report.status === 'open'

    setReports((prev) =>
      prev.map((r) => {
        const matchesListing = r.listing?.id === targetListingId
        const isTargetReport = r.id === report.id
        if (!matchesListing && !isTargetReport) return r
        return {
          ...r,
          status: isTargetReport ? nextStatus : r.status,
          reviewedBy: isTargetReport ? user.id : r.reviewedBy,
          reviewedAt: isTargetReport ? res.reviewedAt : r.reviewedAt,
          listing: r.listing
            ? {
                ...r.listing,
                moderationStatus: 'active',
                removedReason: null,
              }
            : null,
        }
      }),
    )
    setCounts((prev) => ({
      openReports: wasOpen ? Math.max(0, prev.openReports - 1) : prev.openReports,
      removedListings: wasRemoved
        ? Math.max(0, prev.removedListings - 1)
        : prev.removedListings,
    }))
    onListingModerated?.()
  }

  if (verifying) {
    return (
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 px-3.5 pt-2 pb-28 sm:px-5">
        <div className="h-44 animate-pulse rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)]" />
      </main>
    )
  }

  if (verifyError || !isAdmin) {
    return (
      <main className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-4 px-3.5 pt-2 pb-28 sm:px-5">
        <div className="rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-6 text-center shadow-[var(--cs-shadow-card)]">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[var(--cs-danger-soft)] text-[var(--cs-danger-ink)]">
            <ShieldAlert className="size-6" />
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-[var(--cs-ink)]">
            Admin Access Required
          </h1>
          <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--cs-ink-muted)]">
            {verifyError
              ? `Could not verify admin permissions: ${verifyError}`
              : 'This moderation dashboard is restricted to authorized CampusSwap admins via Supabase.'}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <GlassButton
              material="tinted"
              size="md"
              pull={false}
              className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
              onClick={onBack}
            >
              Back to CampusSwap
            </GlassButton>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 px-3.5 pt-2 pb-28 sm:px-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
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
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="size-4 shrink-0 text-[var(--cs-campus-indigo)]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cs-campus-indigo)]">
                Moderation Console
              </span>
            </div>
            <h1 className="truncate text-[24px] font-bold leading-tight tracking-tight text-[var(--cs-ink)] sm:text-[30px]">
              Admin Dashboard
            </h1>
          </div>
        </div>

        <GlassButton
          material="clear"
          size="md"
          pull={false}
          disabled={loading || refreshing}
          icon={<RefreshCw className={refreshing ? 'animate-spin' : ''} />}
          onClick={() => void loadDashboard(true)}
        >
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </GlassButton>
      </div>

      {/* Counts Row */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 shadow-[var(--cs-shadow-card)]">
          <span className="text-xs font-medium text-[var(--cs-ink-muted)]">
            Open Reports
          </span>
          <span className="text-2xl font-bold tabular-nums text-[var(--cs-ink)] sm:text-3xl">
            {loading ? '—' : counts.openReports}
          </span>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 shadow-[var(--cs-shadow-card)]">
          <span className="text-xs font-medium text-[var(--cs-ink-muted)]">
            Removed Listings
          </span>
          <span className="text-2xl font-bold tabular-nums text-[var(--cs-ink)] sm:text-3xl">
            {loading ? '—' : counts.removedListings}
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="no-scrollbar w-full max-w-full overflow-x-auto">
        <GlassTabs<ReportStatus>
          aria-label="Filter moderation reports by status"
          size="md"
          value={statusTab}
          onValueChange={setStatusTab}
          options={FILTER_TABS}
        />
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
            onClick={() => void loadDashboard(true)}
          >
            Retry
          </GlassButton>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)]"
            />
          ))}
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-8 text-center shadow-[var(--cs-shadow-card)]">
          <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-[var(--cs-surface-muted)] text-[var(--cs-ink-muted)]">
            <Flag className="size-5" />
          </div>
          <p className="mt-3 text-sm font-semibold text-[var(--cs-ink)]">
            No {statusTab} reports
          </p>
          <p className="mt-1 text-xs text-[var(--cs-ink-muted)]">
            Reports matching this status will appear here for moderation review.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredReports.map((report) => {
            const statusMeta = REPORT_STATUS_BADGE[report.status]
            const isBusy = busyReportId === report.id
            const isRemoved = report.listing?.moderationStatus === 'removed'

            return (
              <article
                key={report.id}
                className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 shadow-[var(--cs-shadow-card)]"
              >
                {/* Listing preview + badges */}
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start">
                  {report.listing ? (
                    <ProductImage
                      src={report.listing.imageUrl}
                      alt={report.listing.title}
                      category={report.listing.category}
                      className="h-24 w-full shrink-0 rounded-xl sm:h-24 sm:w-32"
                    />
                  ) : (
                    <div className="flex h-24 w-full shrink-0 items-center justify-center rounded-xl bg-[var(--cs-surface-muted)] text-xs text-[var(--cs-ink-muted)] sm:w-32">
                      Listing deleted
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span className="inline-flex rounded-full bg-[var(--cs-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--cs-accent-ink)]">
                        {getReportReasonLabel(report.reason)}
                      </span>
                      {isRemoved && (
                        <span className="inline-flex rounded-full border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--cs-danger-ink)]">
                          Removed by moderators
                        </span>
                      )}
                    </div>

                    <h2 className="mt-1.5 break-words text-base font-bold text-[var(--cs-ink)]">
                      {report.listing?.title ?? 'Deleted listing'}
                    </h2>

                    {report.listing && (
                      <p className="mt-0.5 text-xs text-[var(--cs-ink-muted)]">
                        Seller:{' '}
                        <span className="font-semibold text-[var(--cs-ink)]">
                          {report.listing.sellerName}
                        </span>
                        {report.listing.sellerDept ? ` · ${report.listing.sellerDept}` : ''}
                      </p>
                    )}

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--cs-ink-muted)]">
                      <span>
                        Reported by{' '}
                        <strong className="text-[var(--cs-ink-secondary)]">
                          {report.reporterName}
                        </strong>
                        {report.reporterEmail ? ` (${report.reporterEmail})` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {formatReportTime(report.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>

                {report.details && (
                  <div className="rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--cs-ink-secondary)]">
                    <span className="font-semibold text-[var(--cs-ink)]">Details: </span>
                    {report.details}
                  </div>
                )}

                {isRemoved && report.listing?.removedReason && (
                  <div className="rounded-xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2 text-xs text-[var(--cs-danger-ink)]">
                    <span className="font-semibold">Removal reason: </span>
                    {report.listing.removedReason}
                  </div>
                )}

                {report.reviewedAt && (
                  <p className="text-[11px] text-[var(--cs-ink-muted)]">
                    Last reviewed {formatReportTime(report.reviewedAt)}
                  </p>
                )}

                {/* Moderation Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--cs-border)] pt-3">
                  {report.status === 'open' && (
                    <GlassButton
                      material="clear"
                      size="sm"
                      pull={false}
                      disabled={isBusy}
                      icon={<Eye />}
                      onClick={() => void handleStatusUpdate(report, 'reviewing')}
                    >
                      Mark reviewing
                    </GlassButton>
                  )}

                  {(report.status === 'open' || report.status === 'reviewing') && (
                    <GlassButton
                      material="clear"
                      size="sm"
                      pull={false}
                      disabled={isBusy}
                      icon={<CheckCircle2 />}
                      onClick={() => void handleStatusUpdate(report, 'dismissed')}
                    >
                      Dismiss
                    </GlassButton>
                  )}

                  {report.listing && !isRemoved && (
                    <GlassButton
                      material="tinted"
                      size="sm"
                      pull={false}
                      disabled={isBusy}
                      icon={<Trash2 />}
                      className="bg-[var(--cs-danger)] text-[var(--cs-danger-on)]"
                      onClick={() => {
                        setRemoveTarget(report)
                        setRemovalReason('')
                        setRemovalError(null)
                      }}
                    >
                      Remove listing
                    </GlassButton>
                  )}

                  {report.listing && isRemoved && (
                    <GlassButton
                      material="tinted"
                      size="sm"
                      pull={false}
                      disabled={isBusy}
                      icon={
                        isBusy ? <Loader2 className="animate-spin" /> : <RotateCcw />
                      }
                      className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                      onClick={() => void handleRestoreListing(report)}
                    >
                      Restore listing
                    </GlassButton>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Removal Reason Modal */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {removeTarget && removeTarget.listing && (
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Remove listing reason"
                data-page-transitioning={modalAnimating ? 'true' : undefined}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="fixed inset-0 z-[70] flex w-full max-w-full items-end justify-center bg-[var(--cs-scrim)] sm:items-center sm:p-4"
                onClick={() => {
                  if (!busyReportId) setRemoveTarget(null)
                }}
              >
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 16 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  onAnimationStart={() => setModalAnimating(true)}
                  onAnimationComplete={() => setModalAnimating(false)}
                  className="flex w-full max-w-md min-w-0 flex-col overflow-hidden rounded-t-3xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] p-5 shadow-[var(--cs-shadow-elevated)] will-change-transform sm:rounded-3xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-[var(--cs-ink)]">
                        Remove Listing
                      </h2>
                      <p className="mt-0.5 text-xs text-[var(--cs-ink-muted)]">
                        {removeTarget.listing.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Close removal dialog"
                      disabled={Boolean(busyReportId)}
                      onClick={() => setRemoveTarget(null)}
                      className="flex size-8 items-center justify-center rounded-full bg-[var(--cs-surface-chip)] text-[var(--cs-ink)] transition-transform active:scale-95"
                    >
                      <X className="size-4" />
                    </button>
                  </div>

                  <form onSubmit={handleConfirmRemove} className="mt-4 flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="removal-reason"
                          className="text-xs font-semibold text-[var(--cs-ink)]"
                        >
                          Moderation reason (shown to seller)
                        </label>
                        <span className="text-[11px] tabular-nums text-[var(--cs-ink-muted)]">
                          {removalReason.length}/{MAX_REMOVAL_REASON_LENGTH}
                        </span>
                      </div>
                      <textarea
                        id="removal-reason"
                        rows={3}
                        maxLength={MAX_REMOVAL_REASON_LENGTH}
                        value={removalReason}
                        onChange={(e) => {
                          setRemovalReason(e.target.value)
                          if (removalError) setRemovalError(null)
                        }}
                        placeholder="e.g. Prohibited item or misleading pricing"
                        className="w-full min-w-0 rounded-2xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--cs-ink)] placeholder:text-[var(--cs-ink-muted)]/75 focus:border-[var(--cs-campus-indigo)] focus:bg-[var(--cs-surface)] focus:outline-none"
                      />
                    </div>

                    {removalError && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2 text-xs font-medium text-[var(--cs-danger-ink)]"
                      >
                        {removalError}
                      </div>
                    )}

                    <div className="flex items-center gap-2.5 pt-1 pb-[max(4px,env(safe-area-inset-bottom))]">
                      <GlassButton
                        type="button"
                        material="clear"
                        size="lg"
                        pull={false}
                        disabled={Boolean(busyReportId)}
                        className="flex-1 justify-center"
                        onClick={() => setRemoveTarget(null)}
                      >
                        Cancel
                      </GlassButton>
                      <GlassButton
                        type="submit"
                        material="tinted"
                        size="lg"
                        pull={false}
                        disabled={Boolean(busyReportId)}
                        icon={
                          busyReportId ? (
                            <Loader2 className="animate-spin" />
                          ) : undefined
                        }
                        className="flex-1 justify-center bg-[var(--cs-danger)] text-[var(--cs-danger-on)]"
                      >
                        {busyReportId ? 'Removing...' : 'Remove Listing'}
                      </GlassButton>
                    </div>
                  </form>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </main>
  )
}
