import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Flag, Loader2, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { formatSupabaseError } from '@/lib/error-formatting'
import {
  checkUserAlreadyReported,
  MAX_REPORT_DETAILS_LENGTH,
  REPORT_REASON_OPTIONS,
  submitListingReport,
} from '@/lib/moderation'
import type { Listing, ReportReason } from '@/types/marketplace'

interface ReportSheetProps {
  open: boolean
  listing: Listing | null
  reporterId: string | null
  onClose: () => void
  onRequireAuth?: () => void
}

export function ReportSheet({
  open,
  listing,
  reporterId,
  onClose,
  onRequireAuth,
}: ReportSheetProps) {
  const [reason, setReason] = useState<ReportReason>('spam')
  const [details, setDetails] = useState('')
  const [checkingExisting, setCheckingExisting] = useState(false)
  const [alreadyReported, setAlreadyReported] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [animating, setAnimating] = useState(false)

  useEffect(() => {
    if (!open || !listing) return
    setReason('spam')
    setDetails('')
    setAlreadyReported(false)
    setSubmitted(false)
    setErrorMsg(null)

    if (!reporterId) return
    let active = true
    setCheckingExisting(true)
    void checkUserAlreadyReported(listing.id, reporterId).then((res) => {
      if (!active) return
      setCheckingExisting(false)
      if (res.error) {
        setErrorMsg(formatSupabaseError(res.error))
      } else {
        setAlreadyReported(res.reported)
      }
    })
    return () => {
      active = false
    }
  }, [listing, open, reporterId])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose, open, submitting])

  if (typeof document === 'undefined') return null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!listing) return
    if (!reporterId) {
      onClose()
      onRequireAuth?.()
      return
    }

    setErrorMsg(null)
    setSubmitting(true)
    const res = await submitListingReport({
      listingId: listing.id,
      reporterId,
      reason,
      details,
    })
    setSubmitting(false)

    if (res.alreadyReported) {
      setAlreadyReported(true)
      return
    }
    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
      return
    }

    setSubmitted(true)
  }

  return createPortal(
    <AnimatePresence>
      {open && listing && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Report ${listing.title}`}
          data-page-transitioning={animating ? 'true' : undefined}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="fixed inset-0 z-[60] flex w-full max-w-full items-end justify-center bg-[var(--cs-scrim)] sm:items-center sm:p-4"
          onClick={() => {
            if (!submitting) onClose()
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            onAnimationStart={() => setAnimating(true)}
            onAnimationComplete={() => setAnimating(false)}
            className="flex max-h-[88dvh] w-full max-w-md min-w-0 flex-col overflow-hidden rounded-t-3xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] shadow-[var(--cs-shadow-elevated)] will-change-transform sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--cs-border)] px-5 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--cs-danger-soft)] text-[var(--cs-danger-ink)]">
                  <Flag className="size-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold tracking-tight text-[var(--cs-ink)]">
                    Report Listing
                  </h2>
                  <p className="truncate text-xs text-[var(--cs-ink-muted)]">
                    {listing.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close report sheet"
                disabled={submitting}
                onClick={onClose}
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--cs-surface-chip)] text-[var(--cs-ink)] transition-transform active:scale-95 disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </div>

            {checkingExisting ? (
              <div className="flex flex-col gap-3 p-5">
                <div className="h-12 animate-pulse rounded-2xl bg-[var(--cs-surface-muted)]" />
                <div className="h-12 animate-pulse rounded-2xl bg-[var(--cs-surface-muted)]" />
                <div className="h-24 animate-pulse rounded-2xl bg-[var(--cs-surface-muted)]" />
              </div>
            ) : submitted ? (
              <div className="flex flex-col items-center gap-3 p-6 text-center">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-[var(--cs-success-soft)] text-[var(--cs-success)]">
                  <CheckCircle2 className="size-6" />
                </div>
                <h3 className="text-base font-bold text-[var(--cs-ink)]">
                  Report submitted
                </h3>
                <p className="text-xs leading-relaxed text-[var(--cs-ink-muted)]">
                  Thanks for helping keep CampusSwap safe. Campus moderators will review this listing shortly.
                </p>
                <GlassButton
                  material="tinted"
                  size="lg"
                  pull={false}
                  className="mt-2 w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                  onClick={onClose}
                >
                  Done
                </GlassButton>
              </div>
            ) : alreadyReported ? (
              <div className="flex flex-col items-center gap-3 p-6 text-center">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-[var(--cs-indigo-soft)] text-[var(--cs-indigo-ink)]">
                  <Flag className="size-5" />
                </div>
                <h3 className="text-base font-bold text-[var(--cs-ink)]">
                  Already reported
                </h3>
                <p className="text-xs leading-relaxed text-[var(--cs-ink-muted)]">
                  You already reported this listing. Only one report per listing is needed while our moderators review it.
                </p>
                <GlassButton
                  material="tinted"
                  size="lg"
                  pull={false}
                  className="mt-2 w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                  onClick={onClose}
                >
                  Got it
                </GlassButton>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
                <div className="flex min-w-0 flex-col gap-4 overflow-y-auto p-5">
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cs-ink-muted)]">
                      Why are you reporting this?
                    </span>
                    <div className="flex flex-col gap-2">
                      {REPORT_REASON_OPTIONS.map((opt) => {
                        const selected = reason === opt.value
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setReason(opt.value)}
                            className={`flex w-full min-w-0 items-start justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-transform active:scale-[0.99] ${
                              selected
                                ? 'border-[var(--cs-accent)] bg-[var(--cs-accent-soft)]'
                                : 'border-[var(--cs-border)] bg-[var(--cs-surface-muted)] hover:bg-[var(--cs-surface-chip)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-semibold ${
                                  selected ? 'text-[var(--cs-accent-ink)]' : 'text-[var(--cs-ink)]'
                                }`}
                              >
                                {opt.label}
                              </p>
                              <p className="text-[11px] text-[var(--cs-ink-muted)]">
                                {opt.description}
                              </p>
                            </div>
                            <span
                              aria-hidden
                              className={`mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border ${
                                selected
                                  ? 'border-[var(--cs-accent)] bg-[var(--cs-accent)]'
                                  : 'border-[var(--cs-border-strong)] bg-[var(--cs-surface)]'
                              }`}
                            >
                              {selected && (
                                <span className="size-1.5 rounded-full bg-[var(--cs-accent-on)]" />
                              )}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between px-1">
                      <label
                        htmlFor="report-details"
                        className="text-xs font-semibold text-[var(--cs-ink)]"
                      >
                        Additional details (optional)
                      </label>
                      <span className="text-[11px] tabular-nums text-[var(--cs-ink-muted)]">
                        {details.length}/{MAX_REPORT_DETAILS_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id="report-details"
                      rows={3}
                      maxLength={MAX_REPORT_DETAILS_LENGTH}
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      placeholder="Add any context for campus moderators..."
                      className="w-full min-w-0 rounded-2xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--cs-ink)] placeholder:text-[var(--cs-ink-muted)]/75 focus:border-[var(--cs-campus-indigo)] focus:bg-[var(--cs-surface)] focus:outline-none"
                    />
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
                    >
                      {errorMsg}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5 border-t border-[var(--cs-border)] px-5 pt-3.5 pb-[max(16px,env(safe-area-inset-bottom))]">
                  <GlassButton
                    type="button"
                    material="clear"
                    size="lg"
                    pull={false}
                    disabled={submitting}
                    className="flex-1 justify-center"
                    onClick={onClose}
                  >
                    Cancel
                  </GlassButton>
                  <GlassButton
                    type="submit"
                    material="tinted"
                    size="lg"
                    pull={false}
                    disabled={submitting}
                    icon={submitting ? <Loader2 className="animate-spin" /> : undefined}
                    className="flex-[1.5] justify-center bg-[var(--cs-accent)] text-[var(--cs-accent-on)]"
                  >
                    {submitting ? 'Submitting...' : 'Submit Report'}
                  </GlassButton>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
