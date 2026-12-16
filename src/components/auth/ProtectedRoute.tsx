import type { ReactNode } from 'react'
import { useAuth, type AuthView } from '@/context/AuthContext'
import { EmailVerificationPage } from '@/pages/auth/EmailVerificationPage'
import { LoginPage } from '@/pages/auth/LoginPage'
import { StudentOnboardingPage } from '@/pages/auth/StudentOnboardingPage'

interface ProtectedRouteProps {
  children: ReactNode
  onOpenAuthView: (view: AuthView) => void
  onFallbackDiscover?: () => void
}

export function ProtectedRoute({
  children,
  onOpenAuthView,
  onFallbackDiscover,
}: ProtectedRouteProps) {
  const { user, loading, isEmailVerified, needsOnboarding } = useAuth()

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-md px-3.5 py-10">
        <div className="h-44 animate-pulse rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)]" />
      </div>
    )
  }

  // Logged-out users are redirected directly to Login
  if (!user) {
    return (
      <LoginPage
        onNavigate={onOpenAuthView}
        onSuccess={() => {
          /* AuthContext updates user state and reveals protected view */
        }}
      />
    )
  }

  if (!isEmailVerified) {
    return <EmailVerificationPage onNavigate={onOpenAuthView} />
  }

  if (needsOnboarding) {
    return (
      <StudentOnboardingPage
        onComplete={() => {
          /* AuthContext updates profile automatically, revealing protected children */
        }}
        onCancel={onFallbackDiscover}
      />
    )
  }

  return <>{children}</>
}
