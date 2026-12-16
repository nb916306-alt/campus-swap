import { Field, FieldLabel } from '@ui-sdk/react/field'
import { CheckCircle2, Eye, EyeOff, Lock, Mail } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassInput, GlassInputError } from '@/components/liquid-glass/glass-input'
import { useAuth, type AuthView } from '@/context/AuthContext'

interface ForgotPasswordPageProps {
  onNavigate: (view: AuthView) => void
  onResetDone?: () => void
}

export function ForgotPasswordPage({ onNavigate, onResetDone }: ForgotPasswordPageProps) {
  const { sendPasswordReset, updatePassword, isRecoveryMode, isConfigured } = useAuth()
  const [email, setEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const [updated, setUpdated] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleRequestReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMsg(null)
    if (!email.trim()) {
      setErrorMsg('Enter your registered email address.')
      return
    }
    setSubmitting(true)
    const result = await sendPasswordReset(email.trim())
    setSubmitting(false)
    if (result.error) {
      setErrorMsg(result.error)
      return
    }
    setSent(true)
  }

  const handleUpdatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMsg(null)
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters.')
      return
    }
    setSubmitting(true)
    const result = await updatePassword(newPassword)
    setSubmitting(false)
    if (result.error) {
      setErrorMsg(result.error)
      return
    }
    setUpdated(true)
    onResetDone?.()
  }

  if (isRecoveryMode) {
    return (
      <AuthLayout
        title="Set New Password"
        subtitle="Choose a strong password for your CampusSwap account."
        onBack={() => onNavigate('login')}
      >
        {updated ? (
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <CheckCircle2 className="size-10 text-[var(--cs-success)]" />
            <p className="text-sm font-semibold text-[var(--cs-ink)]">
              Password updated successfully
            </p>
            <GlassButton
              material="tinted"
              size="lg"
              className="mt-2 w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
              onClick={() => onNavigate('login')}
            >
              Continue to App
            </GlassButton>
          </div>
        ) : (
          <form onSubmit={handleUpdatePassword} className="flex flex-col gap-4">
            <Field name="newPassword" className="flex flex-col gap-1.5">
              <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
                New Password
              </FieldLabel>
              <GlassInput
                size="lg"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                clearable={false}
                value={newPassword}
                onValueChange={setNewPassword}
                start={<Lock />}
                end={
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="flex size-7 items-center justify-center rounded-full text-[var(--cs-ink-muted)] hover:text-[var(--cs-ink)]"
                  >
                    {showPassword ? <EyeOff /> : <Eye />}
                  </button>
                }
                className="w-full"
              />
              <GlassInputError match="tooShort">
                Password must be at least 8 characters.
              </GlassInputError>
            </Field>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
              >
                {errorMsg}
              </div>
            )}

            <GlassButton
              type="submit"
              material="tinted"
              size="lg"
              disabled={submitting || !isConfigured}
              className="w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
            >
              {submitting ? 'Updating...' : 'Save New Password'}
            </GlassButton>
          </form>
        )}
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Reset Password"
      subtitle="We will send a password recovery link to your email."
      onBack={() => onNavigate('login')}
    >
      {sent ? (
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <CheckCircle2 className="size-10 text-[var(--cs-success)]" />
          <p className="text-sm font-semibold text-[var(--cs-ink)]">Reset link sent</p>
          <p className="text-xs leading-relaxed text-[var(--cs-ink-muted)]">
            Check <strong className="text-[var(--cs-ink)]">{email}</strong> for your CampusSwap password reset email.
          </p>
          <GlassButton
            material="tinted"
            size="lg"
            className="mt-2 w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
            onClick={() => onNavigate('login')}
          >
            Back to Log In
          </GlassButton>
        </div>
      ) : (
        <form onSubmit={handleRequestReset} className="flex flex-col gap-4">
          <Field name="email" className="flex flex-col gap-1.5">
            <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
              Account Email
            </FieldLabel>
            <GlassInput
              size="lg"
              type="email"
              required
              autoComplete="email"
              placeholder="you@jssateb.ac.in"
              value={email}
              onValueChange={(next) => {
                setEmail(next)
                if (errorMsg) setErrorMsg(null)
              }}
              start={<Mail />}
              className="w-full"
            />
            <GlassInputError match="valueMissing">Enter your email address.</GlassInputError>
            <GlassInputError match="typeMismatch">Enter a valid email address.</GlassInputError>
          </Field>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
            >
              {errorMsg}
            </div>
          )}

          <GlassButton
            type="submit"
            material="tinted"
            size="lg"
            disabled={submitting || !isConfigured}
            className="w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
          >
            {submitting ? 'Sending link...' : 'Send Reset Link'}
          </GlassButton>
        </form>
      )}
    </AuthLayout>
  )
}
