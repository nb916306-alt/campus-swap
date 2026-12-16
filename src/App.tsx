import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  Ban,
  GraduationCap,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Package,
  Shield,
  Sun,
  X,
} from 'lucide-react'
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { RouteErrorBoundary } from '@/components/errors/RouteErrorBoundary'
import { RouteSkeleton } from '@/components/errors/RouteSkeleton'
import { IntroSplash } from '@/components/intro'
import { UserAvatar } from '@/components/auth/UserAvatar'
import { ChatScreen } from '@/components/chats/ChatScreen'
import { BottomNav } from '@/components/layout/BottomNav'
import { TopBar } from '@/components/layout/TopBar'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { setGlassTempo } from '@/components/liquid-glass/engine'
import { BlockedUsersPanel } from '@/components/moderation/BlockedUsersPanel'
import { AuthProvider, useAuth, type AuthView } from '@/context/AuthContext'
import { ThemeProvider, useTheme, type ThemePreference } from '@/context/ThemeContext'
import { CAMPUSES } from '@/data/campuses'
import {
  fetchTotalUnreadCount,
  findOrCreateChat,
  subscribeToUserMessageEvents,
} from '@/lib/chats'
import { checkIsAdmin } from '@/lib/moderation'
import { fetchNotifications, subscribeToNotifications } from '@/lib/notifications'
import { supabase } from '@/lib/supabase'
import { AdminDashboardPage } from '@/pages/AdminDashboardPage'
import { ChatsPage } from '@/pages/ChatsPage'
import { HomePage } from '@/pages/HomePage'
import { MyListingsPage } from '@/pages/MyListingsPage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { SellPage } from '@/pages/SellPage'
import { EmailVerificationPage } from '@/pages/auth/EmailVerificationPage'
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage'
import { LoginPage } from '@/pages/auth/LoginPage'
import { SignupPage } from '@/pages/auth/SignupPage'
import { StudentOnboardingPage } from '@/pages/auth/StudentOnboardingPage'
import { WelcomePage } from '@/pages/auth/WelcomePage'
import type { CampusId, ChatThread, Listing, NavTab } from '@/types/marketplace'

function isAdminRouteLocation(): boolean {
  if (typeof window === 'undefined') return false
  return window.location.pathname === '/admin' || window.location.hash === '#/admin'
}

const INTRO_SESSION_KEY = 'campusswap-intro-shown'
const INTRO_MAX_MS = 3000

function shouldPlayIntro(): boolean {
  if (typeof window === 'undefined') return false
  try {
    if (new URLSearchParams(window.location.search).get('intro') === '1') return true
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) !== '1'
  } catch {
    return true
  }
}

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
  { value: 'light', label: 'Light', icon: <Sun /> },
  { value: 'dark', label: 'Dark', icon: <Moon /> },
  { value: 'system', label: 'System', icon: <Monitor /> },
]

function CampusSwapShell() {
  const { user, profile, loading: authLoading, isEmailVerified, needsOnboarding, isRecoveryMode, signOut } = useAuth()
  const { theme, resolvedTheme, setTheme } = useTheme()
  const [selectedCampus, setSelectedCampus] = useState<CampusId>('jssateb')
  const [activeTab, setActiveTab] = useState<NavTab>('discover')
  const [authView, setAuthView] = useState<AuthView | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [isPageTransitioning, setIsPageTransitioning] = useState(false)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [editingListing, setEditingListing] = useState<Listing | null>(null)
  const [myListingsNotice, setMyListingsNotice] = useState<string | null>(null)
  const [profileNotice, setProfileNotice] = useState<string | null>(null)
  const [activeChat, setActiveChat] = useState<ChatThread | null>(null)
  const [unreadChatsCount, setUnreadChatsCount] = useState(0)
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0)
  const [showNotifications, setShowNotifications] = useState(false)
  const [chatRefreshKey, setChatRefreshKey] = useState(0)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(isAdminRouteLocation)
  const [profileSubView, setProfileSubView] = useState<'main' | 'blocked'>('main')
  const [introVisible, setIntroVisible] = useState(shouldPlayIntro)
  const [introFinished, setIntroFinished] = useState(false)
  const [emailLinkNotice, setEmailLinkNotice] = useState<{ success: boolean; text: string } | null>(null)
  const introStartedAt = useRef(Date.now())
  const introRevealed = useRef(false)
  const userRef = useRef(user)
  userRef.current = user

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const tokenHash = params.get('token_hash')
    const rawType = params.get('type')
    if (!tokenHash || !rawType || !['signup', 'email', 'recovery'].includes(rawType)) return

    params.delete('token_hash')
    params.delete('type')
    const cleanSearch = params.toString()
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`,
    )

    if (!supabase) {
      setEmailLinkNotice({ success: false, text: 'Could not verify this email link. Please request a new one.' })
      return
    }

    const type = rawType as 'signup' | 'email' | 'recovery'
    void supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      .then(({ error }) => {
        if (error) {
          setEmailLinkNotice({ success: false, text: 'This email link is invalid or expired. Please request a new one.' })
          return
        }
        setEmailLinkNotice({
          success: true,
          text: type === 'recovery'
            ? 'Your password reset link is verified. You can now set a new password.'
            : 'Your email is verified. Welcome to CampusSwap!',
        })
      })
      .catch(() => {
        setEmailLinkNotice({ success: false, text: 'Could not verify this email link. Please try again.' })
      })
  }, [])

  const handleIntroDone = useCallback(() => setIntroFinished(true), [])

  const revealIntro = useCallback((force = false) => {
    if (introRevealed.current || (authLoading && !force)) return
    introRevealed.current = true
    setIntroVisible(false)
    // Do not change authentication logic: only pick the existing first screen after the splash.
    if (userRef.current) {
      setAuthView(null)
      setActiveTab('discover')
    } else {
      setAuthView('welcome')
      setActiveTab('discover')
    }
  }, [authLoading])

  useEffect(() => {
    if (introFinished) revealIntro()
  }, [introFinished, revealIntro])

  useEffect(() => {
    if (!introFinished) return
    const remaining = Math.max(0, INTRO_MAX_MS - (Date.now() - introStartedAt.current))
    const timer = window.setTimeout(() => revealIntro(true), remaining)
    return () => window.clearTimeout(timer)
  }, [introFinished, revealIntro])

  useEffect(() => {
    setGlassTempo('quick')
  }, [])

  useEffect(() => {
    const syncRoute = () => {
      setIsAdminRoute(isAdminRouteLocation())
    }
    window.addEventListener('popstate', syncRoute)
    window.addEventListener('hashchange', syncRoute)
    return () => {
      window.removeEventListener('popstate', syncRoute)
      window.removeEventListener('hashchange', syncRoute)
    }
  }, [])

  useEffect(() => {
    if (!user || !isEmailVerified || needsOnboarding) {
      setIsAdmin(false)
      return
    }
    let active = true
    void checkIsAdmin().then((res) => {
      if (!active) return
      setIsAdmin(!res.error && res.isAdmin)
    })
    return () => {
      active = false
    }
  }, [isEmailVerified, needsOnboarding, user])

  useEffect(() => {
    if (isRecoveryMode) {
      setAuthView('forgot-password')
    }
  }, [isRecoveryMode])

  useEffect(() => {
    if (profile?.collegeId) {
      setSelectedCampus(profile.collegeId)
    }
  }, [profile?.collegeId])

  const bumpRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1)
  }, [])

  const refreshUnreadCount = useCallback(async () => {
    if (!user || !isEmailVerified || needsOnboarding) {
      setUnreadChatsCount(0)
      return
    }
    const res = await fetchTotalUnreadCount(user.id)
    if (!res.error) {
      setUnreadChatsCount(res.count)
    }
  }, [isEmailVerified, needsOnboarding, user])

  useEffect(() => {
    if (!user || !isEmailVerified || needsOnboarding) {
      setUnreadChatsCount(0)
      setActiveChat(null)
      return
    }

    void refreshUnreadCount()
    const unsubscribe = subscribeToUserMessageEvents(user.id, () => {
      void refreshUnreadCount()
      setChatRefreshKey((k) => k + 1)
    })

    return () => {
      unsubscribe()
    }
  }, [isEmailVerified, needsOnboarding, refreshUnreadCount, user])

  const refreshNotificationCount = useCallback(async () => {
    if (!user || !isEmailVerified || needsOnboarding) { setUnreadNotificationsCount(0); return }
    const result = await fetchNotifications()
    if (!result.error) setUnreadNotificationsCount(result.data.filter((item) => !item.readAt).length)
  }, [isEmailVerified, needsOnboarding, user])

  useEffect(() => {
    if (!user || !isEmailVerified || needsOnboarding) { setUnreadNotificationsCount(0); return }
    void refreshNotificationCount()
    const unsubscribe = subscribeToNotifications(() => { void refreshNotificationCount() })
    return unsubscribe
  }, [isEmailVerified, needsOnboarding, refreshNotificationCount, user])

  const exitAdminRoute = useCallback(() => {
    setIsAdminRoute(false)
    if (typeof window !== 'undefined' && isAdminRouteLocation()) {
      window.history.pushState({}, '', '/')
    }
  }, [])

  const openAdminRoute = useCallback(() => {
    setAuthView(null)
    setActiveChat(null)
    setIsAdminRoute(true)
    if (typeof window !== 'undefined' && window.location.pathname !== '/admin') {
      window.history.pushState({}, '', '/admin')
    }
  }, [])

  const handleTabChange = useCallback(
    (tab: NavTab) => {
      setShowNotifications(false)
      exitAdminRoute()
      setAuthView(null)
      if (tab !== 'chats') {
        setActiveChat(null)
      }
      if (tab !== 'sell') {
        setEditingListing(null)
      }
      if (tab !== 'my-listings') {
        setMyListingsNotice(null)
      }
      if (tab !== 'profile') {
        setProfileNotice(null)
        setProfileSubView('main')
      }
      setActiveTab(tab)
    },
    [exitAdminRoute],
  )

  const handleGoHome = useCallback(() => {
    handleTabChange('discover')
  }, [handleTabChange])

  const handleSellClick = useCallback(() => {
    setEditingListing(null)
    handleTabChange('sell')
  }, [handleTabChange])

  const handleEditListing = useCallback((listing: Listing) => {
    setAuthView(null)
    setActiveChat(null)
    setEditingListing(listing)
    setActiveTab('sell')
  }, [])

  const handleNotificationsClick = useCallback(() => {
    exitAdminRoute()
    setAuthView(null)
    setActiveChat(null)
    setShowNotifications(true)
  }, [exitAdminRoute])

  const handleNotificationLink = useCallback((link: string) => {
    setShowNotifications(false)
    if (link.startsWith('/chat')) handleTabChange('chats')
    else if (link.startsWith('/listing')) handleTabChange('discover')
    void refreshNotificationCount()
  }, [handleTabChange, refreshNotificationCount])

  const handleMessageSeller = useCallback(
    async (listing: Listing): Promise<{ error: string | null }> => {
      if (!user) {
        setAuthView('login')
        return { error: null }
      }
      if (!isEmailVerified || needsOnboarding) {
        setActiveChat(null)
        setActiveTab('chats')
        return { error: null }
      }

      const res = await findOrCreateChat(listing.id, user.id, listing.sellerId)
      if (res.error || !res.data) {
        return { error: res.error ?? 'Could not open conversation.' }
      }

      setAuthView(null)
      setActiveTab('chats')
      setActiveChat(res.data)
      setChatRefreshKey((k) => k + 1)
      return { error: null }
    },
    [isEmailVerified, needsOnboarding, user],
  )

  const handleLogout = useCallback(async () => {
    await signOut()
    exitAdminRoute()
    setIsAdmin(false)
    setAuthView(null)
    setActiveChat(null)
    setUnreadChatsCount(0)
    setEditingListing(null)
    setMyListingsNotice(null)
    setProfileNotice(null)
    setProfileSubView('main')
    setActiveTab('discover')
  }, [exitAdminRoute, signOut])

  const renderAuthFlow = () => {
    switch (authView) {
      case 'welcome':
        return (
          <WelcomePage
            onNavigate={setAuthView}
            onContinueAsGuest={() => {
              setAuthView(null)
              setActiveTab('discover')
            }}
          />
        )
      case 'login':
        return (
          <LoginPage
            onNavigate={setAuthView}
            onSuccess={() => setAuthView(null)}
          />
        )
      case 'signup':
        return <SignupPage onNavigate={setAuthView} />
      case 'forgot-password':
        return (
          <ForgotPasswordPage
            onNavigate={setAuthView}
            onResetDone={() => setAuthView(null)}
          />
        )
      case 'verify-email':
        return (
          <EmailVerificationPage
            onNavigate={setAuthView}
            onVerified={() => setAuthView(null)}
          />
        )
      case 'onboarding':
        return (
          <StudentOnboardingPage
            onComplete={() => {
              setAuthView(null)
              setProfileNotice('Profile updated successfully.')
              bumpRefresh()
            }}
            onCancel={() => setAuthView(null)}
          />
        )
      default:
        return null
    }
  }

  const campusMeta = CAMPUSES.find((c) => c.id === (profile?.collegeId ?? selectedCampus)) ?? CAMPUSES[0]

  const protectedChats = (
    <ProtectedRoute
      onOpenAuthView={setAuthView}
      onFallbackDiscover={() => handleTabChange('discover')}
    >
      {user && (
        <ChatsPage
          currentUserId={user.id}
          campusShortName={campusMeta.shortName}
          refreshTrigger={chatRefreshKey}
          onSelectChat={(chat) => setActiveChat(chat)}
          onUnreadSynced={setUnreadChatsCount}
          onBrowseDiscover={() => handleTabChange('discover')}
        />
      )}
    </ProtectedRoute>
  )

  const protectedMyListings = (
    <ProtectedRoute
      onOpenAuthView={setAuthView}
      onFallbackDiscover={() => handleTabChange('discover')}
    >
      <MyListingsPage
        onCreateNew={handleSellClick}
        onEditListing={handleEditListing}
        onListingMutated={bumpRefresh}
        successNotice={myListingsNotice}
        onDismissNotice={() => setMyListingsNotice(null)}
      />
    </ProtectedRoute>
  )

  const protectedSell = (
    <ProtectedRoute
      onOpenAuthView={setAuthView}
      onFallbackDiscover={() => handleTabChange('discover')}
    >
      <SellPage
        key={editingListing ? `edit:${editingListing.id}` : 'create'}
        campusId={selectedCampus}
        editingListing={editingListing}
        onCreated={(_listing, mode) => {
          setEditingListing(null)
          bumpRefresh()
          setMyListingsNotice(
            mode === 'edit' ? 'Listing updated successfully.' : 'Listing published to campus!',
          )
          setActiveTab('my-listings')
        }}
        onCancel={() => {
          const returnTab = editingListing ? 'my-listings' : 'discover'
          setEditingListing(null)
          handleTabChange(returnTab)
        }}
      />
    </ProtectedRoute>
  )

  const protectedProfile = (
    <ProtectedRoute
      onOpenAuthView={setAuthView}
      onFallbackDiscover={() => handleTabChange('discover')}
    >
      {profileSubView === 'blocked' && user ? (
        <BlockedUsersPanel
          currentUserId={user.id}
          onBack={() => setProfileSubView('main')}
          onUnblocked={bumpRefresh}
        />
      ) : (
        <div className="flex flex-col gap-4 rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-5 shadow-[var(--cs-shadow-card)] sm:p-6">
        {profileNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--cs-success-border)] bg-[var(--cs-success-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--cs-success-ink)]"
          >
            <span>{profileNotice}</span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setProfileNotice(null)}
              className="flex size-6 items-center justify-center rounded-full text-[var(--cs-success-ink)] hover:opacity-80"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar
              src={profile?.avatarUrl}
              name={profile?.fullName}
              size="lg"
            />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold tracking-tight text-[var(--cs-ink)]">
                {profile?.fullName ?? 'Student Profile'}
              </h1>
              <p className="flex items-center gap-1.5 truncate text-xs text-[var(--cs-ink-muted)]">
                <Mail className="size-3.5 shrink-0" />
                <span className="truncate">{user?.email}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-4 text-xs sm:grid-cols-3">
          <div>
            <p className="font-medium text-[var(--cs-ink-muted)]">College</p>
            <p className="mt-0.5 flex items-center gap-1 font-semibold text-[var(--cs-ink)]">
              <GraduationCap className="size-3.5 shrink-0 text-[var(--cs-accent)]" />
              {campusMeta.shortName}
            </p>
          </div>
          <div>
            <p className="font-medium text-[var(--cs-ink-muted)]">Department</p>
            <p className="mt-0.5 font-semibold text-[var(--cs-ink)]">
              {profile?.department ?? '—'}
            </p>
          </div>
          <div>
            <p className="font-medium text-[var(--cs-ink-muted)]">Semester</p>
            <p className="mt-0.5 font-semibold text-[var(--cs-ink)]">
              {profile?.semester ? `Semester ${profile.semester}` : '—'}
            </p>
          </div>
        </div>

        {/* Appearance Theme Selector */}
        <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--cs-ink)]">Appearance</p>
              <p className="text-[11px] text-[var(--cs-ink-muted)]">
                {theme === 'system'
                  ? `Following device setting (${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`
                  : `${theme === 'dark' ? 'Dark' : 'Light'} theme active`}
              </p>
            </div>
            <div className="no-scrollbar w-full max-w-full overflow-x-auto sm:w-auto">
              <GlassTabs<ThemePreference>
                aria-label="Theme preference"
                size="md"
                value={theme}
                onValueChange={setTheme}
                options={THEME_OPTIONS}
                className="w-full justify-between sm:w-auto"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <GlassButton
            material="clear"
            size="md"
            icon={<Package />}
            onClick={() => handleTabChange('my-listings')}
          >
            My Listings
          </GlassButton>

          <GlassButton
            material="clear"
            size="md"
            onClick={() => setAuthView('onboarding')}
          >
            Edit Student Profile
          </GlassButton>

          <GlassButton
            material="clear"
            size="md"
            icon={<Ban />}
            onClick={() => setProfileSubView('blocked')}
          >
            Blocked Users
          </GlassButton>

          {isAdmin && (
            <GlassButton
              material="clear"
              size="md"
              icon={<Shield />}
              onClick={openAdminRoute}
            >
              Admin Dashboard
            </GlassButton>
          )}

          <GlassButton
            material="tinted"
            size="md"
            icon={<LogOut />}
            className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
            onClick={handleLogout}
          >
            Log Out
          </GlassButton>
        </div>
      </div>
      )}
    </ProtectedRoute>
  )

  const viewKey = authView
    ? `auth:${authView}`
    : isAdminRoute
      ? 'route:admin'
      : showNotifications ? 'notifications' : `tab:${activeTab}`

  useLayoutEffect(() => {
    setIsPageTransitioning(true)
    const fallbackTimer = window.setTimeout(() => setIsPageTransitioning(false), 260)
    return () => window.clearTimeout(fallbackTimer)
  }, [viewKey])

  return (
    <div className="relative min-h-dvh w-full max-w-full overflow-x-clip bg-[var(--cs-bg)] text-[var(--cs-ink)]">
      {emailLinkNotice && (
        <div
          role={emailLinkNotice.success ? 'status' : 'alert'}
          className={`relative z-[10000] mx-auto mt-3 flex max-w-2xl items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium ${
            emailLinkNotice.success
              ? 'border-[var(--cs-success-border)] bg-[var(--cs-success-soft)] text-[var(--cs-success-ink)]'
              : 'border-[var(--cs-warning-border)] bg-[var(--cs-warning-soft)] text-[var(--cs-warning-ink)]'
          }`}
        >
          <span>{emailLinkNotice.text}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setEmailLinkNotice(null)}>
            <X className="size-4" />
          </button>
        </div>
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64 max-w-full overflow-hidden bg-gradient-to-b from-[#ffe9df]/55 via-[#ebe7ff]/35 to-transparent dark:from-[#e85d3f]/15 dark:via-[#4f46e5]/12"
      />

      <Suspense
        fallback={
          <div
            className="fixed inset-0 z-[9999]"
            style={{ backgroundColor: resolvedTheme === 'dark' ? '#0D0E11' : '#F7F5F2' }}
          />
        }
      >
        <AnimatePresence>
          {introVisible && <IntroSplash onDone={handleIntroDone} />}
        </AnimatePresence>
      </Suspense>

      <div className="relative flex min-h-dvh w-full max-w-full flex-col">
        <TopBar
          selectedCampus={selectedCampus}
          unreadNotificationsCount={unreadNotificationsCount}
          onCampusChange={setSelectedCampus}
          onSellClick={handleSellClick}
          onNotificationsClick={handleNotificationsClick}
          hideActions={Boolean(authView) || introVisible}
        />

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={viewKey}
            data-page-transitioning={isPageTransitioning ? 'true' : undefined}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            onAnimationStart={() => setIsPageTransitioning(true)}
            onAnimationComplete={() => setIsPageTransitioning(false)}
            className="w-full max-w-full min-w-0 flex-1"
          >
            <RouteErrorBoundary resetKey={viewKey} onGoHome={handleGoHome}>
              <Suspense fallback={<RouteSkeleton />}>
            {authView ? (
              renderAuthFlow()
            ) : showNotifications ? (
              <NotificationsPage onBack={() => setShowNotifications(false)} onOpenLink={handleNotificationLink} />
            ) : isAdminRoute ? (
              <ProtectedRoute
                onOpenAuthView={setAuthView}
                onFallbackDiscover={() => handleTabChange('discover')}
              >
                <AdminDashboardPage
                  onBack={() => handleTabChange('profile')}
                  onListingModerated={bumpRefresh}
                />
              </ProtectedRoute>
            ) : (
              <HomePage
                campusId={selectedCampus}
                activeTab={activeTab}
                refreshKey={refreshKey}
                onTabChange={handleTabChange}
                onRequireAuth={() => setAuthView('login')}
                onDetailOpenChange={setIsDetailOpen}
                onMessageSeller={handleMessageSeller}
                onUserBlocked={bumpRefresh}
                myListingsContent={protectedMyListings}
                chatsContent={protectedChats}
                sellContent={protectedSell}
                profileContent={protectedProfile}
              />
            )}
              </Suspense>
            </RouteErrorBoundary>
          </motion.div>
        </AnimatePresence>

        <AnimatePresence>
          {activeChat && user && isEmailVerified && !needsOnboarding && (
            <ChatScreen
              key={activeChat.id}
              chat={activeChat}
              currentUserId={user.id}
              onBack={() => {
                setActiveChat(null)
                setChatRefreshKey((k) => k + 1)
                void refreshUnreadCount()
              }}
              onReadUpdated={() => {
                setChatRefreshKey((k) => k + 1)
                void refreshUnreadCount()
              }}
              onThreadActivity={() => {
                setChatRefreshKey((k) => k + 1)
              }}
              onBlockStatusChanged={() => {
                bumpRefresh()
                setChatRefreshKey((k) => k + 1)
              }}
            />
          )}
        </AnimatePresence>

        {!authView && !introVisible && !isAdminRoute && activeTab !== 'sell' && !isDetailOpen && !activeChat && (
          <BottomNav
            activeTab={activeTab}
            unreadChatsCount={unreadChatsCount}
            onTabChange={handleTabChange}
            onQuickSell={handleSellClick}
          />
        )}
      </div>
    </div>
  )
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <CampusSwapShell />
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  )
}

export default App
