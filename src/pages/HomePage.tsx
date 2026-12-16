import { Loader2, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { FeaturedSpotlight } from '@/components/marketplace/FeaturedSpotlight'
import { FilterSheet, type FilterSheetValues } from '@/components/marketplace/FilterSheet'
import { ListingCard } from '@/components/marketplace/ListingCard'
import { ListingDetailModal } from '@/components/marketplace/ListingDetailModal'
import { ConfirmBlockDialog } from '@/components/moderation/ConfirmBlockDialog'
import { ReportSheet } from '@/components/moderation/ReportSheet'
import { useAuth } from '@/context/AuthContext'
import { CAMPUSES } from '@/data/campuses'
import { formatSupabaseError } from '@/lib/error-formatting'
import {
  DISCOVER_PAGE_SIZE,
  fetchFavoriteListings,
  queryCampusListings,
  toggleFavoriteListing,
  type ListingSortOption,
} from '@/lib/listings'
import { blockUser } from '@/lib/moderation'
import type { CampusId, Listing, ListingCategory, NavTab } from '@/types/marketplace'

interface HomePageProps {
  campusId: CampusId
  activeTab: NavTab
  refreshKey?: number
  onTabChange: (tab: NavTab) => void
  onRequireAuth: () => void
  onDetailOpenChange?: (open: boolean) => void
  onMessageSeller?: (listing: Listing) => Promise<{ error: string | null }>
  onUserBlocked?: () => void
  myListingsContent?: React.ReactNode
  chatsContent?: React.ReactNode
  profileContent?: React.ReactNode
  sellContent?: React.ReactNode
}

const CATEGORY_OPTIONS: { value: ListingCategory; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'books', label: 'Books' },
  { value: 'tech', label: 'Tech' },
  { value: 'dorm', label: 'Dorm' },
  { value: 'gear', label: 'Gear' },
]

const SORT_OPTIONS: { value: ListingSortOption; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
]

const DEFAULT_FILTER_VALUES: FilterSheetValues = {
  minPriceInr: null,
  maxPriceInr: null,
  condition: null,
  listingType: null,
}

export function HomePage({
  campusId,
  activeTab,
  refreshKey = 0,
  onTabChange,
  onRequireAuth,
  onDetailOpenChange,
  onMessageSeller,
  onUserBlocked,
  myListingsContent,
  chatsContent,
  profileContent,
  sellContent,
}: HomePageProps) {
  const { user, isConfigured } = useAuth()

  // Discover search, filter, sort & pagination state
  const [category, setCategory] = useState<ListingCategory>('all')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filterValues, setFilterValues] = useState<FilterSheetValues>(DEFAULT_FILTER_VALUES)
  const [sortBy, setSortBy] = useState<ListingSortOption>('newest')
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)

  const [campusListings, setCampusListings] = useState<Listing[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [listingsLoading, setListingsLoading] = useState<boolean>(true)
  const [loadingMore, setLoadingMore] = useState<boolean>(false)
  const [listingsError, setListingsError] = useState<string | null>(null)
  const [retryCounter, setRetryCounter] = useState(0)

  // Wishlist & detail sheet state
  const [favoriteIds, setFavoriteIds] = useState<string[]>([])
  const [favoriteListings, setFavoriteListings] = useState<Listing[]>([])
  const [favoriteError, setFavoriteError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [messagingId, setMessagingId] = useState<string | null>(null)
  const [messageError, setMessageError] = useState<string | null>(null)
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null)
  const [reportTarget, setReportTarget] = useState<Listing | null>(null)
  const [blockTarget, setBlockTarget] = useState<{
    sellerId: string
    sellerName: string
  } | null>(null)
  const [blockingSeller, setBlockingSeller] = useState(false)
  const [blockError, setBlockError] = useState<string | null>(null)
  const feedRef = useRef<HTMLElement>(null)
  const lastCampusRef = useRef<CampusId>(campusId)

  const campus = useMemo(
    () => CAMPUSES.find((c) => c.id === campusId) ?? CAMPUSES[0],
    [campusId],
  )

  // Hide floating bottom nav whenever a sheet/modal is open
  useEffect(() => {
    onDetailOpenChange?.(
      Boolean(selectedListing) ||
        filterSheetOpen ||
        Boolean(reportTarget) ||
        Boolean(blockTarget),
    )
  }, [blockTarget, filterSheetOpen, onDetailOpenChange, reportTarget, selectedListing])

  useEffect(() => {
    return () => {
      onDetailOpenChange?.(false)
    }
  }, [onDetailOpenChange])

  // Debounce search input by 300ms
  useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === debouncedSearch) return
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [debouncedSearch, searchInput])

  const discoverFilters = useMemo(
    () => ({
      category,
      searchQuery: debouncedSearch,
      minPriceInr: filterValues.minPriceInr,
      maxPriceInr: filterValues.maxPriceInr,
      condition: filterValues.condition,
      listingType: filterValues.listingType,
      sortBy,
    }),
    [category, debouncedSearch, filterValues, sortBy],
  )

  // Load first page (12 items) from Supabase whenever query criteria change,
  // resetting stale filters cleanly when campus changes without firing a duplicate fetch.
  useEffect(() => {
    if (lastCampusRef.current !== campusId) {
      lastCampusRef.current = campusId
      const hasStaleCriteria =
        category !== 'all' ||
        searchInput !== '' ||
        debouncedSearch !== '' ||
        filterValues.minPriceInr !== null ||
        filterValues.maxPriceInr !== null ||
        filterValues.condition !== null ||
        filterValues.listingType !== null ||
        sortBy !== 'newest'

      if (hasStaleCriteria) {
        setCategory('all')
        setSearchInput('')
        setDebouncedSearch('')
        setFilterValues(DEFAULT_FILTER_VALUES)
        setSortBy('newest')
        return
      }
    }

    let active = true

    async function loadFirstPage() {
      setListingsLoading(true)
      setListingsError(null)
      const res = await queryCampusListings(
        campusId,
        discoverFilters,
        0,
        DISCOVER_PAGE_SIZE,
      )
      if (!active) return
      if (res.error) {
        setListingsError(formatSupabaseError(res.error))
        setCampusListings([])
        setTotalCount(0)
        setHasMore(false)
      } else {
        setCampusListings(res.data)
        setTotalCount(res.totalCount)
        setHasMore(res.hasMore)
      }
      setListingsLoading(false)
    }

    void loadFirstPage()
    return () => {
      active = false
    }
  }, [campusId, category, debouncedSearch, discoverFilters, filterValues, refreshKey, retryCounter, searchInput, sortBy])

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    setListingsError(null)
    const res = await queryCampusListings(
      campusId,
      discoverFilters,
      campusListings.length,
      DISCOVER_PAGE_SIZE,
    )
    setLoadingMore(false)
    if (res.error) {
      setListingsError(formatSupabaseError(res.error))
      return
    }
    setCampusListings((prev) => {
      const seen = new Set(prev.map((item) => item.id))
      const appended = res.data.filter((item) => !seen.has(item.id))
      return [...prev, ...appended]
    })
    setTotalCount(res.totalCount)
    setHasMore(res.hasMore)
  }, [campusId, campusListings.length, discoverFilters, hasMore, loadingMore])

  // Load wishlist favorites
  useEffect(() => {
    let active = true

    async function loadFavorites() {
      if (!isConfigured || !user) {
        setFavoriteIds([])
        setFavoriteListings([])
        setFavoriteError(null)
        return
      }

      const res = await fetchFavoriteListings(user.id)
      if (!active) return
      if (res.error) {
        setFavoriteError(formatSupabaseError(res.error))
      } else {
        setFavoriteIds(res.ids)
        setFavoriteListings(res.listings)
        setFavoriteError(null)
      }
    }

    void loadFavorites()
    return () => {
      active = false
    }
  }, [isConfigured, user, refreshKey])

  const savedSet = useMemo(() => new Set(favoriteIds), [favoriteIds])

  // Local filtering for Saved tab only (Discover uses real Supabase query results)
  const savedSearchFiltered = useMemo(() => {
    const term = debouncedSearch.toLowerCase()
    if (!term) return favoriteListings
    return favoriteListings.filter(
      (item) =>
        item.title.toLowerCase().includes(term) ||
        (item.description?.toLowerCase().includes(term) ?? false),
    )
  }, [debouncedSearch, favoriteListings])

  const displayedListings =
    activeTab === 'saved' ? savedSearchFiltered : campusListings

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (filterValues.minPriceInr !== null || filterValues.maxPriceInr !== null) {
      count += 1
    }
    if (filterValues.condition !== null) count += 1
    if (filterValues.listingType !== null) count += 1
    return count
  }, [filterValues])

  const hasAnyActiveCriteria =
    activeFilterCount > 0 ||
    category !== 'all' ||
    debouncedSearch.length > 0 ||
    sortBy !== 'newest'

  const handleClearAll = useCallback(() => {
    setCategory('all')
    setSearchInput('')
    setDebouncedSearch('')
    setFilterValues(DEFAULT_FILTER_VALUES)
    setSortBy('newest')
  }, [])

  const toggleSave = useCallback(
    async (id: string) => {
      if (!user) {
        onRequireAuth()
        return
      }

      const isCurrentlySaved = savedSet.has(id)
      setFavoriteError(null)

      setFavoriteIds((prev) =>
        isCurrentlySaved ? prev.filter((item) => item !== id) : [...prev, id],
      )
      if (isCurrentlySaved) {
        setFavoriteListings((prev) => prev.filter((item) => item.id !== id))
      } else {
        const match = campusListings.find((item) => item.id === id)
        if (match) {
          setFavoriteListings((prev) =>
            prev.some((item) => item.id === id) ? prev : [match, ...prev],
          )
        }
      }

      if (!isConfigured) return

      setSavingId(id)
      const res = await toggleFavoriteListing(user.id, id, isCurrentlySaved)
      setSavingId(null)
      if (res.error) {
        setFavoriteError(formatSupabaseError(res.error))
        setFavoriteIds((prev) =>
          isCurrentlySaved ? [...prev, id] : prev.filter((item) => item !== id),
        )
        const refreshed = await fetchFavoriteListings(user.id)
        if (!refreshed.error) {
          setFavoriteIds(refreshed.ids)
          setFavoriteListings(refreshed.listings)
        }
      }
    },
    [campusListings, isConfigured, onRequireAuth, savedSet, user],
  )

  const handleExploreClick = useCallback(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    feedRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })
  }, [])

  const handleMessageSeller = useCallback(
    async (listing: Listing) => {
      if (!onMessageSeller) return
      setMessageError(null)
      setMessagingId(listing.id)
      const res = await onMessageSeller(listing)
      setMessagingId(null)
      if (res.error) {
        setMessageError(formatSupabaseError(res.error))
      } else {
        setSelectedListing(null)
      }
    },
    [onMessageSeller],
  )

  if (activeTab === 'my-listings') {
    return (
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 px-3.5 pt-2 pb-28 sm:px-5">
        {myListingsContent}
      </main>
    )
  }

  if (activeTab === 'chats') {
    return (
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 overflow-x-clip px-3.5 pt-2 pb-28 sm:px-5">
        {chatsContent ?? (
          <div className="rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-6 text-center shadow-[var(--cs-shadow-card)]">
            <h1 className="text-xl font-bold tracking-tight text-[var(--cs-ink)]">
              Chats
            </h1>
            <p className="mt-1 text-xs text-[var(--cs-ink-muted)]">
              Sign in to start private buyer and seller chats in {campus.shortName}.
            </p>
            <div className="mt-4 flex justify-center">
              <GlassButton
                material="tinted"
                size="md"
                className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                onClick={onRequireAuth}
              >
                Log In
              </GlassButton>
            </div>
          </div>
        )}
      </main>
    )
  }

  if (activeTab === 'sell') {
    return (
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 px-3.5 pt-2 pb-10 sm:px-5">
        {sellContent ?? (
          <div className="rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-6 text-center shadow-[var(--cs-shadow-card)]">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cs-accent)]">
              Seller Studio · {campus.shortName}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--cs-ink)]">
              List an Item on Campus
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--cs-ink-muted)]">
              Create a listing for your campus community.
            </p>
            <div className="mt-5 flex justify-center">
              <GlassButton
                material="tinted"
                size="md"
                className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                onClick={() => onTabChange('discover')}
              >
                Back to Discover
              </GlassButton>
            </div>
          </div>
        )}
      </main>
    )
  }

  if (activeTab === 'profile') {
    return (
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 px-3.5 pt-2 pb-28 sm:px-5">
        {profileContent ?? (
          <div className="rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-6 shadow-[var(--cs-shadow-card)]">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cs-campus-indigo)]">
              Student Profile
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--cs-ink)]">
              {campus.shortName} Student Account
            </h1>
            <p className="mt-1.5 text-sm text-[var(--cs-ink-muted)]">
              Campus authentication via <span className="font-medium text-[var(--cs-ink)]">@{campus.domain}</span>.
            </p>
            <div className="mt-5">
              <GlassButton
                material="tinted"
                size="md"
                className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                onClick={() => onTabChange('discover')}
              >
                Explore Marketplace
              </GlassButton>
            </div>
          </div>
        )}
      </main>
    )
  }

  const countToShow =
    activeTab === 'saved' ? displayedListings.length : totalCount

  return (
    <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 px-3.5 pt-1.5 pb-28 sm:gap-5 sm:px-5">
      {/* Editorial Discover Header */}
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[var(--cs-ink)] sm:text-[32px]">
              {activeTab === 'saved' ? 'Saved Items' : 'Discover'}
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-[var(--cs-ink-muted)] sm:text-sm">
              {listingsLoading && activeTab === 'discover' && campusListings.length === 0 ? (
                `Searching ${campus.shortName} listings...`
              ) : (
                <>
                  <span>
                    {countToShow} {countToShow === 1 ? 'listing' : 'listings'}{' '}
                    {activeTab === 'saved'
                      ? 'saved for campus meetup'
                      : `in ${campus.shortName}`}
                  </span>
                  {listingsLoading && activeTab === 'discover' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cs-surface-chip)] px-2 py-0.5 text-[11px] font-medium text-[var(--cs-ink-secondary)]">
                      <Loader2 className="size-3 animate-spin" />
                      Updating
                    </span>
                  )}
                </>
              )}
            </p>
          </div>

          {activeTab === 'discover' && hasAnyActiveCriteria && (
            <button
              type="button"
              onClick={handleClearAll}
              className="shrink-0 rounded-full bg-[var(--cs-surface-chip)] px-3 py-1 text-xs font-semibold text-[var(--cs-ink)] transition-colors hover:bg-[var(--cs-surface-chip-hover)]"
            >
              Clear all
            </button>
          )}
        </div>

        {/* Debounced Liquid Glass Search */}
        <GlassInput
          size="lg"
          type="search"
          aria-label="Search campus listings"
          placeholder="Search textbooks, calculators, dorm gear..."
          value={searchInput}
          onValueChange={setSearchInput}
          start={<Search />}
          clearLabel="Clear search"
          className="w-full"
        />
      </section>

      {activeTab === 'discover' && !hasAnyActiveCriteria && (
        <FeaturedSpotlight
          campusName={campus.shortName}
          onExploreClick={handleExploreClick}
        />
      )}

      {/* Category Chips + Filters & Sort Bar */}
      {activeTab === 'discover' && (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="no-scrollbar w-full max-w-full overflow-x-auto">
            <GlassTabs
              aria-label="Filter listings by category"
              size="md"
              value={category}
              onValueChange={setCategory}
              options={CATEGORY_OPTIONS}
            />
          </div>

          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <GlassButton
                material="clear"
                size="md"
                pull={false}
                icon={<SlidersHorizontal />}
                iconPosition="start"
                onClick={() => setFilterSheetOpen(true)}
                className="shrink-0"
              >
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="ml-0.5 inline-flex size-5 items-center justify-center rounded-full bg-[var(--cs-accent)] text-[11px] font-bold text-[var(--cs-accent-on)]">
                    {activeFilterCount}
                  </span>
                )}
              </GlassButton>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs font-semibold text-[var(--cs-campus-indigo)] underline-offset-4 hover:underline"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1 sm:max-w-[220px] sm:flex-initial">
              <GlassSelect
                label={<span className="sr-only">Sort listings</span>}
                options={SORT_OPTIONS}
                value={sortBy}
                onValueChange={(next) => {
                  if (next) setSortBy(next as ListingSortOption)
                }}
                className="w-full [&>span:first-child]:hidden"
              />
            </div>
          </div>
        </div>
      )}

      {(listingsError || favoriteError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
        >
          <span>{listingsError || favoriteError}</span>
          {listingsError && activeTab === 'discover' && (
            <GlassButton
              material="clear"
              size="sm"
              pull={false}
              onClick={() => setRetryCounter((c) => c + 1)}
            >
              Retry
            </GlassButton>
          )}
        </div>
      )}

      {/* 2-Column Mobile-First Marketplace Grid */}
      <section ref={feedRef} aria-label="Campus listings" className="min-w-0">
        {activeTab === 'saved' && !user ? (
          <div className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-7 text-center shadow-[var(--cs-shadow-card)]">
            <p className="text-sm font-semibold text-[var(--cs-ink)]">
              Sign in to view your saved items
            </p>
            <p className="mt-1 text-xs text-[var(--cs-ink-muted)]">
              Save listings across devices and coordinate campus meetups from your student account.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <GlassButton
                material="tinted"
                size="md"
                className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                onClick={onRequireAuth}
              >
                Log In
              </GlassButton>
              <GlassButton
                material="clear"
                size="md"
                onClick={() => onTabChange('discover')}
              >
                Browse Discover
              </GlassButton>
            </div>
          </div>
        ) : listingsLoading && activeTab === 'discover' && campusListings.length === 0 ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-60 animate-pulse rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)]"
              />
            ))}
          </div>
        ) : displayedListings.length === 0 ? (
          <div className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-7 text-center shadow-[var(--cs-shadow-card)]">
            <p className="text-sm font-semibold text-[var(--cs-ink)]">
              {activeTab === 'saved'
                ? 'No saved items yet.'
                : hasAnyActiveCriteria
                  ? 'No listings match your filters'
                  : `No active listings in ${campus.shortName} yet.`}
            </p>
            <p className="mt-1 text-xs text-[var(--cs-ink-muted)]">
              {activeTab === 'saved'
                ? 'Tap the heart on any listing to keep it here for quick campus meetup.'
                : hasAnyActiveCriteria
                  ? 'Try broadening your search, price range, or category.'
                  : 'Be the first student on campus to list an item for sale.'}
            </p>
            <div className="mt-4 flex justify-center">
              {activeTab === 'saved' ? (
                <GlassButton
                  material="tinted"
                  size="md"
                  className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                  onClick={() => onTabChange('discover')}
                >
                  Explore Discover
                </GlassButton>
              ) : hasAnyActiveCriteria ? (
                <GlassButton
                  material="tinted"
                  size="md"
                  className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                  onClick={handleClearAll}
                >
                  Clear all filters
                </GlassButton>
              ) : (
                <GlassButton
                  material="tinted"
                  size="md"
                  icon={<Plus />}
                  className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                  onClick={() => onTabChange('sell')}
                >
                  List an Item
                </GlassButton>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div
              className={`grid grid-cols-2 gap-2.5 transition-opacity duration-150 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4 ${
                listingsLoading && activeTab === 'discover' ? 'opacity-60' : 'opacity-100'
              }`}
            >
              {displayedListings.map((listing) => (
                <ListingCard
                  key={listing.id}
                  listing={listing}
                  isSaved={savedSet.has(listing.id)}
                  onToggleSave={toggleSave}
                  onSelect={(item) => {
                    setMessageError(null)
                    setSelectedListing(item)
                  }}
                />
              ))}
            </div>

            {activeTab === 'discover' && hasMore && (
              <div className="flex justify-center">
                <GlassButton
                  material="clear"
                  size="lg"
                  pull={false}
                  disabled={loadingMore}
                  onClick={handleLoadMore}
                >
                  {loadingMore ? 'Loading more...' : 'Load more'}
                </GlassButton>
              </div>
            )}
          </div>
        )}
      </section>

      <FilterSheet
        open={filterSheetOpen}
        values={filterValues}
        onClose={() => setFilterSheetOpen(false)}
        onApply={setFilterValues}
        onClearAll={handleClearAll}
      />

      <ListingDetailModal
        listing={selectedListing}
        isSaved={selectedListing ? savedSet.has(selectedListing.id) : false}
        isSaving={Boolean(selectedListing && savingId === selectedListing.id)}
        isMessaging={Boolean(selectedListing && messagingId === selectedListing.id)}
        messageError={messageError}
        isOwner={Boolean(user && selectedListing && selectedListing.sellerId === user.id)}
        onClose={() => {
          setMessageError(null)
          setSelectedListing(null)
        }}
        onToggleSave={toggleSave}
        onMessageSeller={onMessageSeller ? handleMessageSeller : undefined}
        onReportListing={(item) => {
          if (!user) {
            setSelectedListing(null)
            onRequireAuth()
            return
          }
          setReportTarget(item)
        }}
        onBlockSeller={(item) => {
          if (!user) {
            setSelectedListing(null)
            onRequireAuth()
            return
          }
          setBlockError(null)
          setBlockTarget({ sellerId: item.sellerId, sellerName: item.sellerName })
        }}
      />

      <ReportSheet
        open={Boolean(reportTarget)}
        listing={reportTarget}
        reporterId={user?.id ?? null}
        onClose={() => setReportTarget(null)}
        onRequireAuth={onRequireAuth}
      />

      <ConfirmBlockDialog
        open={Boolean(blockTarget)}
        userName={blockTarget?.sellerName ?? 'this user'}
        busy={blockingSeller}
        errorMsg={blockError}
        onCancel={() => {
          if (!blockingSeller) {
            setBlockTarget(null)
            setBlockError(null)
          }
        }}
        onConfirm={async () => {
          if (!user || !blockTarget) return
          setBlockingSeller(true)
          setBlockError(null)
          const res = await blockUser(user.id, blockTarget.sellerId)
          setBlockingSeller(false)
          if (res.error) {
            setBlockError(formatSupabaseError(res.error))
            return
          }
          const blockedSellerId = blockTarget.sellerId
          setCampusListings((prev) =>
            prev.filter((item) => item.sellerId !== blockedSellerId),
          )
          setFavoriteListings((prev) =>
            prev.filter((item) => item.sellerId !== blockedSellerId),
          )
          setBlockTarget(null)
          setSelectedListing(null)
          onUserBlocked?.()
        }}
      />
    </main>
  )
}
