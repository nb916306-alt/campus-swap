import { Compass, Heart, MessageCircle, Package, Plus, User } from 'lucide-react'
import { useMemo } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import type { NavTab } from '@/types/marketplace'

interface BottomNavProps {
  activeTab: NavTab
  unreadChatsCount?: number
  onTabChange: (tab: NavTab) => void
  onQuickSell: () => void
}

type DockTab = Exclude<NavTab, 'sell'>

export function BottomNav({
  activeTab,
  unreadChatsCount = 0,
  onTabChange,
  onQuickSell,
}: BottomNavProps) {
  const pillValue: DockTab | null = activeTab === 'sell' ? null : activeTab

  const navOptions = useMemo(
    () => [
      {
        value: 'discover' as const,
        label: <span className="hidden md:inline">Discover</span>,
        'aria-label': 'Discover',
        icon: <Compass />,
      },
      {
        value: 'saved' as const,
        label: <span className="hidden md:inline">Saved</span>,
        'aria-label': 'Saved',
        icon: <Heart />,
      },
      {
        value: 'my-listings' as const,
        label: <span className="hidden md:inline">My Items</span>,
        'aria-label': 'My Listings',
        icon: <Package />,
      },
      {
        value: 'chats' as const,
        label: <span className="hidden md:inline">Chats</span>,
        'aria-label':
          unreadChatsCount > 0 ? `Chats (${unreadChatsCount} unread)` : 'Chats',
        icon: (
          <span
            className={`relative inline-flex ${unreadChatsCount > 0 ? 'md:mr-0.5' : ''}`}
          >
            <MessageCircle />
            {unreadChatsCount > 0 && (
              <span
                aria-hidden
                className="pointer-events-none absolute -top-1.5 -right-2 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cs-accent)] px-1 text-[9px] font-bold leading-none tabular-nums text-[var(--cs-accent-on)] shadow-xs"
              >
                {unreadChatsCount > 9 ? '9+' : unreadChatsCount}
              </span>
            )}
          </span>
        ),
      },
      {
        value: 'profile' as const,
        label: <span className="hidden md:inline">Profile</span>,
        'aria-label': 'Profile',
        icon: <User />,
      },
    ],
    [unreadChatsCount],
  )

  return (
    <nav
      aria-label="Mobile navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex max-w-full items-center justify-center px-2.5 pb-[max(12px,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto flex max-w-full min-w-0 items-center gap-1.5 sm:gap-2 will-change-transform">
        <GlassTabs<DockTab>
          aria-label="Primary sections"
          size="md"
          value={pillValue}
          onValueChange={onTabChange}
          options={navOptions}
          className="max-w-full shadow-[var(--cs-shadow-dock)] sm:h-12"
        />

        <GlassButton
          material="tinted"
          size="md"
          pull={false}
          icon={<Plus />}
          aria-label="Sell an item"
          aria-pressed={activeTab === 'sell'}
          className={`h-10 w-10 shrink-0 !px-0 shadow-[var(--cs-shadow-dock)] sm:h-12 sm:w-12 ${
            activeTab === 'sell'
              ? 'bg-[var(--cs-accent)] text-[var(--cs-accent-on)]'
              : 'bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]'
          }`}
          onClick={onQuickSell}
        />
      </div>
    </nav>
  )
}
