import { ArrowRight, ShieldCheck } from 'lucide-react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import type { AuthView } from '@/context/AuthContext'

interface WelcomePageProps {
  onNavigate: (view: AuthView) => void
  onContinueAsGuest?: () => void
  reason?: string
}

export function WelcomePage({ onNavigate, onContinueAsGuest, reason }: WelcomePageProps) {
  return (
    <AuthLayout
      title="Welcome to CampusSwap"
      subtitle="Your Campus. Your Community. Your Marketplace."
      onBack={onContinueAsGuest}
    >
      {reason && (
        <div className="rounded-2xl border border-[var(--cs-campus-indigo)]/25 bg-[var(--cs-indigo-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-indigo-ink)]">
          {reason}
        </div>
      )}

      <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-3.5 text-xs leading-relaxed text-[var(--cs-ink-secondary)]">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--cs-campus-indigo)]" />
        <span>
          Trade textbooks, electronics, and dorm essentials with your campus community{' '}
          <strong className="text-[var(--cs-ink)]">JSS Academy of Technical Education, Bengaluru</strong>{' '}
          students.
        </span>
      </div>

      <div className="flex flex-col gap-2.5 pt-1">
        <GlassButton
          material="tinted"
          size="lg"
          icon={<ArrowRight />}
          className="w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
          onClick={() => onNavigate('signup')}
        >
          Create Student Account
        </GlassButton>

        <GlassButton
          material="clear"
          size="lg"
          className="w-full justify-center"
          onClick={() => onNavigate('login')}
        >
          Log In
        </GlassButton>
      </div>

      {onContinueAsGuest && (
        <button
          type="button"
          onClick={onContinueAsGuest}
          className="mx-auto mt-1 text-xs font-medium text-[var(--cs-ink-muted)] underline-offset-4 hover:text-[var(--cs-ink)] hover:underline"
        >
          Continue browsing Discover feed
        </button>
      )}
    </AuthLayout>
  )
}
