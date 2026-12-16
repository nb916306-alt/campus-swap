import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassInput, GlassInputError } from '@/components/liquid-glass/glass-input'
import { useAuth, type AuthView } from '@/context/AuthContext'

interface SignupPageProps {
  onNavigate: (view: AuthView) => void
}

export function SignupPage({ onNavigate }: SignupPageProps) {
  const { signUp, isConfigured } = useAuth()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMsg(null)

    const cleanName = fullName.trim()
    const cleanEmail = email.trim()

    if (cleanName.length < 2) {
      setErrorMsg('Enter your full name.')
      return
    }
    if (!cleanEmail) {
      setErrorMsg('Enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.')
      return
    }

    setSubmitting(true)
    const result = await signUp(cleanEmail, password, cleanName)
    setSubmitting(false)

    if (result.error) {
      setErrorMsg(result.error)
      return
    }

    if (result.needsEmailVerification) {
      onNavigate('verify-email')
    } else {
      onNavigate('onboarding')
    }
  }

  return (
    <AuthLayout
      title="Create Account"
      subtitle="Join your campus marketplace in under a minute."
      onBack={() => onNavigate('welcome')}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate={false}>
        <Field name="fullName" className="flex flex-col gap-1.5">
          <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
            Full Name
          </FieldLabel>
          <GlassInput
            size="lg"
            type="text"
            required
            minLength={2}
            autoComplete="name"
            placeholder="Aarav Kulkarni"
            value={fullName}
            onValueChange={setFullName}
            start={<User />}
            className="w-full"
          />
          <GlassInputError match="valueMissing">Enter your full name.</GlassInputError>
          <GlassInputError match="tooShort">Name is too short.</GlassInputError>
        </Field>

        <Field name="email" className="flex flex-col gap-1.5">
          <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
            Student Email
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
          <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
            Password
          </FieldLabel>
          <GlassInput
            size="lg"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="Minimum 8 characters"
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
          <GlassInputError match="valueMissing">Choose a password.</GlassInputError>
          <GlassInputError match="tooShort">
            Use at least 8 characters.
          </GlassInputError>
        </Field>

        <Field name="confirmPassword" className="flex flex-col gap-1.5">
          <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
            Confirm Password
          </FieldLabel>
          <GlassInput
            size="lg"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="Re-enter your password"
            clearable={false}
            value={confirmPassword}
            onValueChange={(next) => {
              setConfirmPassword(next)
              if (errorMsg) setErrorMsg(null)
            }}
            start={<Lock />}
            className="w-full"
          />
          <GlassInputError match="valueMissing">Confirm your password.</GlassInputError>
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
          {submitting ? 'Creating account...' : 'Create Account'}
        </GlassButton>
      </form>

      <p className="text-center text-xs text-[var(--cs-ink-muted)]">
        Already have an account?{' '}
        <button
          type="button"
          onClick={() => onNavigate('login')}
          className="font-semibold text-[var(--cs-ink)] underline-offset-4 hover:underline"
        >
          Log In
        </button>
      </p>
    </AuthLayout>
  )
}
