import { ArrowRight, GraduationCap } from 'lucide-react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'

interface FeaturedSpotlightProps {
  campusName: string
  onExploreClick: () => void
}

export function FeaturedSpotlight({ campusName, onExploreClick }: FeaturedSpotlightProps) {
  return (
    <section
      aria-label="Campus marketplace highlight"
      className="relative overflow-hidden rounded-3xl bg-[#f4dfd6] p-3.5 sm:p-5 [contain:layout_paint] dark:bg-[#1a1824]"
    >
      {/* Lightweight radial & linear gradient backdrop */}
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_88%_14%,rgba(232,93,63,0.34),transparent_46%),radial-gradient(circle_at_12%_88%,rgba(79,70,229,0.24),transparent_48%),linear-gradient(135deg,#ffcab8_0%,#e4d9ff_52%,#c7e2ff_100%)] dark:bg-[radial-gradient(circle_at_88%_14%,rgba(255,122,92,0.28),transparent_48%),radial-gradient(circle_at_12%_88%,rgba(129,140,248,0.30),transparent_50%),linear-gradient(135deg,#2a1b18_0%,#211f37_52%,#162436_100%)]"
      />

      <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <GlassCard className="relative max-w-xl rounded-2xl p-3.5 text-[var(--cs-ink)] sm:p-4" blur={1.5}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--cs-campus-indigo)] sm:text-xs">
              <GraduationCap className="size-3.5 shrink-0 sm:size-4" />
              <span className="truncate">Student Exchange · {campusName}</span>
            </div>
          </div>

          <h2 className="mt-1.5 text-[17px] font-bold leading-snug tracking-tight text-[var(--cs-ink)] sm:text-xl">
            Semester Essentials, Zero Shipping
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--cs-ink-secondary)]">
            Buy and sell textbooks, calculators, electronics, and hostel gear directly with fellow {campusName} students on campus.
          </p>
        </GlassCard>

        <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
          <GlassButton
            material="clear"
            size="md"
            pull={false}
            icon={<ArrowRight />}
            onClick={onExploreClick}
          >
            Browse Deals
          </GlassButton>
        </div>
      </div>
    </section>
  )
}
