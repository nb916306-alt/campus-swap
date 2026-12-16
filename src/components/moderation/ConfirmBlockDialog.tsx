import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, ShieldAlert, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { GlassButton } from '@/components/liquid-glass/glass-button'

interface ConfirmBlockDialogProps {
  open: boolean
  userName: string
  busy?: boolean
  errorMsg?: string | null
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmBlockDialog({
  open,
  userName,
  busy = false,
  errorMsg = null,
  onCancel,
  onConfirm,
}: ConfirmBlockDialogProps) {
  const [animating, setAnimating] = useState(false)

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [busy, onCancel, open])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Block ${userName}`}
          data-page-transitioning={animating ? 'true' : undefined}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="fixed inset-0 z-[70] flex w-full max-w-full items-end justify-center bg-[var(--cs-scrim)] sm:items-center sm:p-4"
          onClick={() => {
            if (!busy) onCancel()
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            onAnimationStart={() => setAnimating(true)}
            onAnimationComplete={() => setAnimating(false)}
            className="flex w-full max-w-sm min-w-0 flex-col overflow-hidden rounded-t-3xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] p-5 shadow-[var(--cs-shadow-elevated)] will-change-transform sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--cs-danger-soft)] text-[var(--cs-danger-ink)]">
                <ShieldAlert className="size-5" />
              </div>
              <button
                type="button"
                aria-label="Close confirmation"
                disabled={busy}
                onClick={onCancel}
                className="flex size-8 items-center justify-center rounded-full bg-[var(--cs-surface-chip)] text-[var(--cs-ink)] transition-transform active:scale-95 disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </div>

            <h2 className="mt-3.5 text-lg font-bold tracking-tight text-[var(--cs-ink)]">
              Block {userName}?
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--cs-ink-muted)]">
              You won&apos;t see each other&apos;s listings in Discover or Search, and neither of you will be able to start chats or send messages to each other. You can unblock them anytime in Profile.
            </p>

            {errorMsg && (
              <div
                role="alert"
                className="mt-3 rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
              >
                {errorMsg}
              </div>
            )}

            <div className="mt-5 flex items-center gap-2.5 pb-[max(4px,env(safe-area-inset-bottom))]">
              <GlassButton
                type="button"
                material="clear"
                size="lg"
                pull={false}
                disabled={busy}
                className="flex-1 justify-center"
                onClick={onCancel}
              >
                Cancel
              </GlassButton>
              <GlassButton
                type="button"
                material="tinted"
                size="lg"
                pull={false}
                disabled={busy}
                icon={busy ? <Loader2 className="animate-spin" /> : undefined}
                className="flex-1 justify-center bg-[var(--cs-danger)] text-[var(--cs-danger-on)]"
                onClick={onConfirm}
              >
                {busy ? 'Blocking...' : 'Block User'}
              </GlassButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
