import { AlertTriangle, ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { useAuth } from '@/context/AuthContext'

interface AuthLayoutProps {
  title: string
  subtitle: string
  onBack?: () => void
  children: ReactNode
}

export function AuthLayout({ title, subtitle, onBack, children }: AuthLayoutProps) {
  const { isConfigured } = useAuth()

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-3.5 pt-2 pb-28 sm:px-4">
      <div className="relative overflow-hidden rounded-[28px] border border-[var(--cs-border)] bg-[var(--cs-surface)] shadow-[var(--cs-shadow-elevated)]">
        {/* Soft Apple-style gradient header */}
        <div className="relative overflow-hidden bg-[radial-gradient(circle_at_85%_15%,rgba(232,93,63,0.32),transparent_48%),radial-gradient(circle_at_15%_85%,rgba(79,70,229,0.28),transparent_52%),linear-gradient(135deg,#ffd6c9_0%,#e7ddff_52%,#cfe5ff_100%)] px-5 pt-5 pb-6 dark:bg-[radial-gradient(circle_at_85%_15%,rgba(255,122,92,0.28),transparent_48%),radial-gradient(circle_at_15%_85%,rgba(129,140,248,0.32),transparent_52%),linear-gradient(135deg,#2a1b18_0%,#211f37_52%,#162436_100%)]">
          <div className="flex items-center justify-between gap-2">
            {onBack ? (
              <GlassButton
                material="clear"
                size="md"
                icon={<ArrowLeft />}
                aria-label="Go back"
                className="w-10 !px-0"
                onClick={onBack}
              />
            ) : (
              <div className="flex size-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#e85d3f] via-[#f07b5f] to-[#4f46e5] shadow-sm">
                <BrandLogo className="size-7" />
              </div>
            )}

            <span className="rounded-full border border-[var(--cs-glass-border)] bg-[var(--cs-glass-fill)] px-3 py-1 text-[11px] font-semibold text-[var(--cs-ink)]">
              CampusSwap · JSSATEB
            </span>
          </div>

          <GlassCard className="mt-4 rounded-2xl p-4" blur={1.5}>
            <h1 className="text-[22px] font-bold leading-tight tracking-tight text-[var(--cs-ink)]">
              {title}
            </h1>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--cs-ink-secondary)]">
              {subtitle}
            </p>
          </GlassCard>
        </div>

        {/* Form / Action Sheet */}
        <div className="flex flex-col gap-4 p-5">
          {!isConfigured && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-[var(--cs-warning-border)] bg-[var(--cs-warning-soft)] p-3 text-xs leading-relaxed text-[var(--cs-warning-ink)]"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--cs-warning-ink)]" />
              <div>
                <p className="font-semibold">Supabase backend not configured</p>
                <p className="mt-0.5 opacity-90">
                  Add <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> and{' '}
                  <code className="font-mono font-semibold">VITE_SUPABASE_PUBLISHABLE_KEY</code> in{' '}
                  <code className="font-mono">.env</code> to enable real student signup and login.
                </p>
              </div>
            </div>
          )}

          {children}
        </div>
      </div>
    </div>
  )
}
