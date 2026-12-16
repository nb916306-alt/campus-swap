import { Bell, MapPin } from 'lucide-react'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { CAMPUSES } from '@/data/campuses'
import type { CampusId } from '@/types/marketplace'

interface TopBarProps {
  selectedCampus: CampusId
  onCampusChange: (campus: CampusId) => void
  onSellClick: () => void
  onNotificationsClick?: () => void
  unreadNotificationsCount?: number
  hideActions?: boolean
}

export function TopBar({
  selectedCampus,
  onCampusChange,
  onSellClick,
  onNotificationsClick,
  unreadNotificationsCount = 0,
  hideActions = false,
}: TopBarProps) {
  const campusOptions = CAMPUSES.map((c) => ({
    value: c.id,
    label: c.shortName,
    disabled: !c.active,
  }))

  return (
    <header className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-3.5 pt-3.5 pb-2 sm:px-5 sm:pt-4">
      {/* Brand + Quick Toolbar Row (40px height) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#e85d3f] via-[#f07b5f] to-[#4f46e5] shadow-sm">
            <BrandLogo className="size-7" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[16px] font-bold tracking-tight text-[var(--cs-ink)] sm:text-[17px]">
                CampusSwap
              </span>
              <span className="hidden rounded-full bg-[var(--cs-surface-chip)] px-2 py-0.5 text-[11px] font-medium text-[var(--cs-ink-muted)] sm:inline-block">
                Beta
              </span>
            </div>
            <p className="truncate text-[11px] font-medium text-[var(--cs-ink-muted)]">
              Your Campus. Your Community. Your Marketplace.
            </p>
          </div>
        </div>

        {!hideActions && <div className="flex shrink-0 items-center gap-2">
          <GlassButtonGroup aria-label="Campus notifications" size="md">
            <GlassButtonGroupItem
              aria-label={
                unreadNotificationsCount > 0
                  ? `Notifications (${unreadNotificationsCount} unread)`
                  : 'Notifications'
              }
              onClick={onNotificationsClick}
            >
              <span className="relative inline-flex">
                <Bell />
                {unreadNotificationsCount > 0 && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -top-0.5 -right-0.5 size-2 rounded-full bg-[var(--cs-accent)] ring-2 ring-[var(--cs-surface)]"
                  />
                )}
              </span>
            </GlassButtonGroupItem>
          </GlassButtonGroup>

          <GlassButton
            material="tinted"
            size="md"
            className="bg-[var(--cs-primary-btn)] px-4 text-[var(--cs-primary-btn-ink)]"
            onClick={onSellClick}
          >
            Sell
          </GlassButton>
        </div>}
      </div>

      {/* Campus Selector Row (48px height matching GlassSelect) */}
      <div className="flex items-center justify-between gap-2">
        <GlassSelect
          label={
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--cs-ink-muted)]">
              <MapPin className="size-3.5 text-[var(--cs-accent)]" />
              Active Campus
            </span>
          }
          options={campusOptions}
          value={selectedCampus}
          onValueChange={(val) => {
            if (val) onCampusChange(val as CampusId)
          }}
          className="w-full sm:w-72"
        />
      </div>
    </header>
  )
}
