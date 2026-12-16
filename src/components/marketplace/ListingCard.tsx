import { Heart, MapPin } from 'lucide-react'
import { memo } from 'react'
import { ProductImage } from '@/components/marketplace/ProductImage'
import type { Listing } from '@/types/marketplace'

interface ListingCardProps {
  listing: Listing
  isSaved: boolean
  onToggleSave: (id: string) => void
  onSelect: (listing: Listing) => void
}

function formatCardPrice(listing: Listing): string {
  if (listing.listingType === 'free') return 'Free'
  if (listing.listingType === 'exchange') {
    return listing.priceInr > 0
      ? `Swap · ₹${listing.priceInr.toLocaleString('en-IN')}`
      : 'Exchange'
  }
  return `₹${listing.priceInr.toLocaleString('en-IN')}`
}

export const ListingCard = memo(function ListingCard({
  listing,
  isSaved,
  onToggleSave,
  onSelect,
}: ListingCardProps) {
  const sellerMeta = listing.sellerDept
    ? `${listing.sellerName} · ${listing.sellerDept}`
    : listing.sellerName

  return (
    <article className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] shadow-[var(--cs-shadow-card)] transition-transform duration-150 ease-out active:scale-[0.985] [contain:layout_style_paint]">
      {/* Save / favorite button separated cleanly from the card click target */}
      <button
        type="button"
        aria-label={isSaved ? `Remove ${listing.title} from saved` : `Save ${listing.title}`}
        onClick={() => onToggleSave(listing.id)}
        className="absolute top-2 left-2 z-10 flex size-8 items-center justify-center rounded-full border border-[var(--cs-border)] bg-[var(--cs-surface)]/95 text-[var(--cs-ink)] shadow-sm transition-transform duration-150 ease-out active:scale-90"
      >
        <Heart
          className={`size-4 ${isSaved ? 'fill-[var(--cs-accent)] text-[var(--cs-accent)]' : 'text-[var(--cs-ink)]'}`}
        />
      </button>

      {listing.moderationStatus === 'removed' ? (
        <span className="pointer-events-none absolute top-2 right-2 z-10 rounded-full bg-[var(--cs-danger)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cs-danger-on)] shadow-sm">
          Removed by moderators
        </span>
      ) : (
        listing.status === 'reserved' && (
          <span className="pointer-events-none absolute top-2 right-2 z-10 rounded-full bg-indigo-600/95 px-2 py-0.5 text-[10px] font-semibold text-[#faf9f6] shadow-sm">
            Reserved
          </span>
        )
      )}

      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(listing)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect(listing)
          }
        }}
        className="flex min-w-0 flex-1 cursor-pointer flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--cs-campus-indigo)] focus-visible:ring-inset"
      >
        <ProductImage
          src={listing.imageUrl}
          alt={listing.title}
          category={listing.category}
        />

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-2.5 sm:p-3">
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-[var(--cs-ink-muted)]">
              {sellerMeta}
            </p>
            <h3 className="mt-0.5 line-clamp-2 min-h-[2.35rem] text-[13px] font-semibold leading-snug text-[var(--cs-ink)] sm:text-[14px]">
              {listing.title}
            </h3>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5 pt-0.5">
            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <span className="truncate text-[14px] font-bold text-[var(--cs-ink)] sm:text-[15px]">
                {formatCardPrice(listing)}
              </span>
              <span className="shrink-0 rounded-md bg-[var(--cs-surface-chip)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--cs-ink-secondary)]">
                {listing.condition}
              </span>
            </div>

            <div className="flex min-w-0 items-center gap-1 text-[11px] text-[var(--cs-ink-muted)]">
              <MapPin className="size-3 shrink-0" />
              <span className="truncate">{listing.meetupSpot}</span>
            </div>
          </div>
        </div>
      </div>
    </article>
  )
})
