import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Eye, EyeOff, Lock, Mail } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassInput, GlassInputError } from '@/components/liquid-glass/glass-input'
import { useAuth, type AuthView } from '@/context/AuthContext'

interface LoginPageProps {
  onNavigate: (view: AuthView) => void
  onSuccess?: () => void
}

export function LoginPage({ onNavigate, onSuccess }: LoginPageProps) {
  const { signIn, isConfigured } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMsg(null)

    const cleanEmail = email.trim()
    if (!cleanEmail || !password) {
      setErrorMsg('Enter both your email address and password.')
      return
    }

    setSubmitting(true)
    const result = await signIn(cleanEmail, password)
    setSubmitting(false)

    if (result.error) {
      setErrorMsg(result.error)
      return
    }

    if (result.needsEmailVerification) {
      onNavigate('verify-email')
      return
    }

    onSuccess?.()
  }

  return (
    <AuthLayout
      title="Log In"
      subtitle="Sign in to your CampusSwap student account."
      onBack={() => onNavigate('welcome')}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate={false}>
        <Field name="email" className="flex flex-col gap-1.5">
          <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
            Email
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

        <Field name="password" className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between px-1">
            <FieldLabel className="text-xs font-semibold text-[var(--cs-ink)]">
              Password
            </FieldLabel>
            <button
              type="button"
              onClick={() => onNavigate('forgot-password')}
              className="text-xs font-medium text-[var(--cs-campus-indigo)] hover:underline"
            >
              Forgot password?
            </button>
          </div>
          <GlassInput
            size="lg"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={6}
            autoComplete="current-password"
            placeholder="Enter your password"
            clearable={false}
            value={password}
            onValueChange={(next) => {
              setPassword(next)
              if (errorMsg) setErrorMsg(null)
            }}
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
          <GlassInputError match="valueMissing">Enter your password.</GlassInputError>
          <GlassInputError match="tooShort">
            Password must be at least 6 characters.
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
          className="mt-1 w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
        >
          {submitting ? 'Signing in...' : 'Log In'}
        </GlassButton>
      </form>

      <p className="text-center text-xs text-[var(--cs-ink-muted)]">
        New to CampusSwap?{' '}
        <button
          type="button"
          onClick={() => onNavigate('signup')}
          className="font-semibold text-[var(--cs-ink)] underline-offset-4 hover:underline"
        >
          Create Account
        </button>
      </p>
    </AuthLayout>
  )
}
