import { MailCheck, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { useAuth, type AuthView } from '@/context/AuthContext'

interface EmailVerificationPageProps {
  onNavigate: (view: AuthView) => void
  onVerified?: () => void
}

export function EmailVerificationPage({ onNavigate, onVerified }: EmailVerificationPageProps) {
  const { user, pendingVerificationEmail, resendVerification, refreshSession, isConfigured } =
    useAuth()
  const [resending, setResending] = useState(false)
  const [checking, setChecking] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const targetEmail = user?.email ?? pendingVerificationEmail ?? ''

  const handleResend = async () => {
    setErrorMsg(null)
    setFeedback(null)
    if (!targetEmail) {
      setErrorMsg('No email address found. Please sign up or log in again.')
      return
    }
    setResending(true)
    const result = await resendVerification(targetEmail)
    setResending(false)
    if (result.error) {
      setErrorMsg(result.error)
      return
    }
    setFeedback(`Verification email resent to ${targetEmail}.`)
  }

  const handleRefresh = async () => {
    setErrorMsg(null)
    setFeedback(null)
    setChecking(true)
    await refreshSession()
    setChecking(false)
    onVerified?.()
  }

  return (
    <AuthLayout
      title="Verify Your Email"
      subtitle="Confirm your email address to unlock CampusSwap trading."
      onBack={() => onNavigate('login')}
    >
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-4 text-center">
        <div className="flex size-12 items-center justify-center rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] shadow-sm">
          <MailCheck className="size-6 text-[var(--cs-campus-indigo)]" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[var(--cs-ink)]">Check your inbox</p>
          <p className="text-xs leading-relaxed text-[var(--cs-ink-muted)]">
            {targetEmail ? (
              <>
                We sent a confirmation link to{' '}
                <strong className="text-[var(--cs-ink)]">{targetEmail}</strong>.
              </>
            ) : (
              'Open the confirmation link sent to your student email address.'
            )}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-[var(--cs-success-border)] bg-[var(--cs-success-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-success-ink)]">
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
        >
          {errorMsg}
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        <GlassButton
          material="tinted"
          size="lg"
          icon={<RefreshCw />}
          disabled={checking || !isConfigured}
          className="w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
          onClick={handleRefresh}
        >
          {checking ? 'Checking...' : "I've Verified My Email"}
        </GlassButton>

        <GlassButton
          material="clear"
          size="lg"
          disabled={resending || !isConfigured || !targetEmail}
          className="w-full justify-center"
          onClick={handleResend}
        >
          {resending ? 'Sending...' : 'Resend Verification Email'}
        </GlassButton>
      </div>
    </AuthLayout>
  )
}
