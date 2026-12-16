import { BookmarkCheck, CheckCircle2, MapPin, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { ProductImage } from '@/components/marketplace/ProductImage'
import { useAuth } from '@/context/AuthContext'
import { formatSupabaseError } from '@/lib/error-formatting'
import { deleteListing, fetchMyListings, updateListingStatus } from '@/lib/listings'
import type { Listing, ListingStatus } from '@/types/marketplace'

interface MyListingsPageProps {
  onCreateNew: () => void
  onEditListing: (listing: Listing) => void
  onListingMutated: () => void
  successNotice?: string | null
  onDismissNotice?: () => void
}

const STATUS_BADGE: Record<ListingStatus, { label: string; className: string }> = {
  active: { label: 'Active', className: 'border border-[var(--cs-success-border)] bg-[var(--cs-success-soft)] text-[var(--cs-success-ink)]' },
  reserved: { label: 'Reserved', className: 'border border-[var(--cs-campus-indigo)]/25 bg-[var(--cs-indigo-soft)] text-[var(--cs-indigo-ink)]' },
  sold: { label: 'Sold', className: 'border border-[var(--cs-warning-border)] bg-[var(--cs-warning-soft)] text-[var(--cs-warning-ink)]' },
  archived: { label: 'Archived', className: 'border border-[var(--cs-border)] bg-[var(--cs-surface-chip)] text-[var(--cs-ink-secondary)]' },
}

function formatPriceLabel(item: Listing): string {
  if (item.listingType === 'free' || item.priceInr === 0) {
    return item.listingType === 'exchange' ? 'Exchange' : 'Free'
  }
  const formatted = `₹${item.priceInr.toLocaleString('en-IN')}`
  return item.listingType === 'exchange' ? `Swap · ${formatted}` : formatted
}

export function MyListingsPage({
  onCreateNew,
  onEditListing,
  onListingMutated,
  successNotice = null,
  onDismissNotice,
}: MyListingsPageProps) {
  const { user } = useAuth()
  const [listings, setListings] = useState<Listing[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadListings = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setErrorMsg(null)
    const res = await fetchMyListings(user.id)
    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
    } else {
      setListings(res.data)
    }
    setLoading(false)
  }, [user])

  useEffect(() => {
    void loadListings()
  }, [loadListings])

  const handleStatusChange = async (item: Listing, nextStatus: ListingStatus) => {
    if (!user) return
    setBusyId(item.id)
    setErrorMsg(null)
    const res = await updateListingStatus(item.id, user.id, nextStatus)
    setBusyId(null)
    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
      return
    }
    setListings((prev) =>
      prev.map((l) => (l.id === item.id ? { ...l, status: nextStatus } : l)),
    )
    onListingMutated()
  }

  const handleDelete = async (item: Listing) => {
    if (!user) return
    setBusyId(item.id)
    setErrorMsg(null)
    const res = await deleteListing(item.id, user.id, item.imageUrls)
    setBusyId(null)
    if (res.error) {
      setErrorMsg(formatSupabaseError(res.error))
      return
    }
    setListings((prev) => prev.filter((l) => l.id !== item.id))
    onListingMutated()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[var(--cs-ink)] sm:text-[32px]">
            My Listings
          </h1>
          <p className="mt-0.5 text-sm text-[var(--cs-ink-muted)]">
            Manage items you are selling, exchanging, or giving away
          </p>
        </div>

        <GlassButton
          material="tinted"
          size="md"
          icon={<Plus />}
          className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
          onClick={onCreateNew}
        >
          List Item
        </GlassButton>
      </div>

      {successNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--cs-success-border)] bg-[var(--cs-success-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--cs-success-ink)]"
        >
          <span>{successNotice}</span>
          {onDismissNotice && (
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={onDismissNotice}
              className="flex size-6 items-center justify-center rounded-full text-[var(--cs-success-ink)] hover:opacity-80"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
        >
          <span>{errorMsg}</span>
          <GlassButton material="clear" size="sm" onClick={() => void loadListings()}>
            Retry
          </GlassButton>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)]"
            />
          ))}
        </div>
      ) : listings.length === 0 ? (
        <div className="rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-8 text-center shadow-[var(--cs-shadow-card)]">
          <p className="text-base font-semibold text-[var(--cs-ink)]">
            You haven&apos;t listed anything yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--cs-ink-muted)]">
            Sell, exchange, or give away textbooks, calculators, or dorm gear to fellow students right on campus.
          </p>
          <div className="mt-5 flex justify-center">
            <GlassButton
              material="tinted"
              size="md"
              icon={<Plus />}
              className="bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
              onClick={onCreateNew}
            >
              Create First Listing
            </GlassButton>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {listings.map((item) => {
            const badge = STATUS_BADGE[item.status]
            const isBusy = busyId === item.id
            return (
              <article
                key={item.id}
                className="flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-3.5 shadow-[var(--cs-shadow-card)]"
              >
                <div className="flex min-w-0 flex-col gap-3">
                  <ProductImage
                    src={item.imageUrl}
                    alt={item.title}
                    category={item.category}
                    className="max-h-[220px] w-full rounded-xl"
                  />

                  <div className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {item.moderationStatus === 'removed' ? (
                          <span className="inline-flex shrink-0 rounded-full border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--cs-danger-ink)]">
                            Removed by moderators
                          </span>
                        ) : (
                          <span
                            className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        )}
                      </div>
                      <span className="min-w-0 break-words text-base font-bold tabular-nums text-[var(--cs-ink)]">
                        {formatPriceLabel(item)}
                      </span>
                    </div>

                    <h2 className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--cs-ink)]">
                      {item.title}
                    </h2>

                    <p className="flex min-w-0 items-center gap-1 text-xs text-[var(--cs-ink-muted)]">
                      <MapPin className="size-3.5 shrink-0 text-[var(--cs-accent)]" />
                      <span className="min-w-0 break-words">{item.meetupSpot}</span>
                    </p>

                    {item.moderationStatus === 'removed' && (
                      <div className="mt-1 rounded-xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3 py-2 text-xs text-[var(--cs-danger-ink)]">
                        <p className="font-semibold">Removed by moderators</p>
                        {item.removedReason && (
                          <p className="mt-0.5 opacity-90">{item.removedReason}</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 border-t border-[var(--cs-border)] pt-2.5">
                  {item.moderationStatus !== 'removed' && (
                    <>
                      <GlassButton
                        material="clear"
                        size="sm"
                        disabled={isBusy}
                        icon={<Pencil />}
                        onClick={() => onEditListing(item)}
                      >
                        Edit
                      </GlassButton>

                      {item.status !== 'reserved' && item.status !== 'sold' && (
                        <GlassButton
                          material="clear"
                          size="sm"
                          disabled={isBusy}
                          icon={<BookmarkCheck />}
                          onClick={() => handleStatusChange(item, 'reserved')}
                        >
                          Reserved
                        </GlassButton>
                      )}

                      {item.status !== 'sold' && (
                        <GlassButton
                          material="clear"
                          size="sm"
                          disabled={isBusy}
                          icon={<CheckCircle2 />}
                          onClick={() => handleStatusChange(item, 'sold')}
                        >
                          Sold
                        </GlassButton>
                      )}

                      {item.status !== 'active' && (
                        <GlassButton
                          material="clear"
                          size="sm"
                          disabled={isBusy}
                          icon={<RotateCcw />}
                          onClick={() => handleStatusChange(item, 'active')}
                        >
                          Relist
                        </GlassButton>
                      )}
                    </>
                  )}

                  <GlassButton
                    material="clear"
                    size="sm"
                    disabled={isBusy}
                    icon={<Trash2 />}
                    className="text-[var(--cs-danger)]"
                    onClick={() => handleDelete(item)}
                  >
                    Delete
                  </GlassButton>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
