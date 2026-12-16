import { AnimatePresence, motion } from 'framer-motion'
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  Tag,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { UserAvatar } from '@/components/auth/UserAvatar'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { ProductImage } from '@/components/marketplace/ProductImage'
import type { Listing } from '@/types/marketplace'

interface ListingDetailModalProps {
  listing: Listing | null
  isSaved: boolean
  isSaving?: boolean
  isMessaging?: boolean
  messageError?: string | null
  isOwner: boolean
  onClose: () => void
  onToggleSave: (id: string) => void
  onMessageSeller?: (listing: Listing) => void
  onReportListing?: (listing: Listing) => void
  onBlockSeller?: (listing: Listing) => void
}

const CATEGORY_LABELS: Record<Listing['category'], string> = {
  books: 'Course Books',
  tech: 'Campus Tech',
  dorm: 'Hostel & Dorm',
  gear: 'Lab & Gear',
}

const LISTING_TYPE_LABELS: Record<Listing['listingType'], { label: string; className: string }> = {
  sell: { label: 'For Sale', className: 'bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]' },
  exchange: { label: 'Exchange', className: 'bg-[var(--cs-accent-soft)] text-[var(--cs-accent-ink)]' },
  free: { label: 'Free', className: 'bg-[var(--cs-success-soft)] text-[var(--cs-success-ink)]' },
}

const STATUS_META: Record<Exclude<Listing['status'], 'active'>, { label: string; className: string }> = {
  reserved: { label: 'Reserved', className: 'border border-[var(--cs-campus-indigo)]/25 bg-[var(--cs-indigo-soft)] text-[var(--cs-indigo-ink)]' },
  sold: { label: 'Sold', className: 'border border-[var(--cs-warning-border)] bg-[var(--cs-warning-soft)] text-[var(--cs-warning-ink)]' },
  archived: { label: 'Archived', className: 'border border-[var(--cs-border)] bg-[var(--cs-surface-chip)] text-[var(--cs-ink-secondary)]' },
}

function formatDetailPrice(listing: Listing): string {
  if (listing.listingType === 'free') return 'Free'
  if (listing.listingType === 'exchange') {
    return listing.priceInr > 0
      ? `Swap · ₹${listing.priceInr.toLocaleString('en-IN')}`
      : 'Exchange'
  }
  return `₹${listing.priceInr.toLocaleString('en-IN')}`
}

function formatRelativeTime(isoDate: string): string {
  const timestamp = Date.parse(isoDate)
  if (Number.isNaN(timestamp)) return 'Recently listed'
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSeconds < 60) return 'Just now'
  const diffMinutes = Math.floor(diffSeconds / 60)
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return '1 day ago'
  if (diffDays < 30) return `${diffDays} days ago`
  const diffMonths = Math.floor(diffDays / 30)
  if (diffMonths === 1) return '1 month ago'
  if (diffMonths < 12) return `${diffMonths} months ago`
  return new Date(timestamp).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function ListingDetailModal({
  listing,
  isSaved,
  isSaving = false,
  isMessaging = false,
  messageError = null,
  isOwner,
  onClose,
  onToggleSave,
  onMessageSeller,
  onReportListing,
  onBlockSeller,
}: ListingDetailModalProps) {
  const [photoIndex, setPhotoIndex] = useState(0)
  const galleryRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setPhotoIndex(0)
    if (galleryRef.current) {
      galleryRef.current.scrollLeft = 0
    }
  }, [listing?.id])

  useEffect(() => {
    if (!listing) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [listing, onClose])

  if (typeof document === 'undefined') return null

  const photos = listing
    ? listing.imageUrls.length > 0
      ? listing.imageUrls
      : listing.imageUrl
        ? [listing.imageUrl]
        : []
    : []

  const scrollToPhoto = (nextIndex: number) => {
    const el = galleryRef.current
    if (!el || photos.length <= 1) return
    const wrapped = (nextIndex + photos.length) % photos.length
    setPhotoIndex(wrapped)
    el.scrollTo({ left: wrapped * el.clientWidth, behavior: 'smooth' })
  }

  const handleGalleryScroll = () => {
    const el = galleryRef.current
    if (!el || el.clientWidth <= 0) return
    const idx = Math.round(el.scrollLeft / el.clientWidth)
    if (idx !== photoIndex && idx >= 0 && idx < photos.length) {
      setPhotoIndex(idx)
    }
  }

  const sellerLine = listing
    ? [
        listing.sellerName,
        listing.sellerDept,
        listing.sellerSemester ? `Sem ${listing.sellerSemester}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  const typeBadge = listing ? LISTING_TYPE_LABELS[listing.listingType] : null
  const statusBadge =
    listing && listing.status !== 'active' ? STATUS_META[listing.status] : null

  return createPortal(
    <AnimatePresence>
      {listing && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={listing.title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="fixed inset-0 z-50 flex w-full max-w-full items-end justify-center overflow-x-clip bg-[var(--cs-scrim)] p-0 sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="relative flex max-h-[90dvh] w-full max-w-lg min-w-0 flex-col overflow-hidden rounded-t-3xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] shadow-[var(--cs-shadow-elevated)] sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Swipeable CSS Scroll-Snap Photo Gallery */}
            <div className="relative w-full shrink-0 overflow-hidden bg-[var(--cs-surface-muted)]">
              {photos.length > 1 ? (
                <div
                  ref={galleryRef}
                  onScroll={handleGalleryScroll}
                  className="no-scrollbar flex w-full snap-x snap-mandatory overflow-x-auto scroll-smooth"
                >
                  {photos.map((src, idx) => (
                    <div key={`${src}-${idx}`} className="w-full shrink-0 snap-center snap-always">
                      <ProductImage
                        src={src}
                        alt={`${listing.title} photo ${idx + 1}`}
                        category={listing.category}
                        className="aspect-[16/10] max-h-[260px] w-full"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <ProductImage
                  src={photos[0] ?? null}
                  alt={listing.title}
                  category={listing.category}
                  className="aspect-[16/10] max-h-[260px] w-full"
                />
              )}

              <button
                type="button"
                aria-label="Close listing details"
                onClick={onClose}
                className="absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-full border border-[var(--cs-border)] bg-[var(--cs-surface)]/95 text-[var(--cs-ink)] shadow-sm transition-transform active:scale-95"
              >
                <X className="size-4" />
              </button>

              <button
                type="button"
                aria-label={isSaved ? 'Remove from saved' : 'Save listing'}
                disabled={isSaving}
                onClick={() => onToggleSave(listing.id)}
                className="absolute top-3 left-3 z-10 flex size-9 items-center justify-center rounded-full border border-[var(--cs-border)] bg-[var(--cs-surface)]/95 text-[var(--cs-ink)] shadow-sm transition-transform active:scale-95 disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="size-4 animate-spin text-[var(--cs-accent)]" />
                ) : (
                  <Heart
                    className={`size-4 ${isSaved ? 'fill-[var(--cs-accent)] text-[var(--cs-accent)]' : 'text-[var(--cs-ink)]'}`}
                  />
                )}
              </button>

              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() => scrollToPhoto(photoIndex - 1)}
                    className="absolute top-1/2 left-3 z-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--cs-border)] bg-[var(--cs-surface)]/90 text-[var(--cs-ink)] shadow-sm"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() => scrollToPhoto(photoIndex + 1)}
                    className="absolute top-1/2 right-3 z-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--cs-border)] bg-[var(--cs-surface)]/90 text-[var(--cs-ink)] shadow-sm"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                  <span className="pointer-events-none absolute right-3 bottom-2.5 z-10 rounded-full bg-[#171615]/75 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#faf9f6]">
                    {photoIndex + 1}/{photos.length}
                  </span>
                  <div className="absolute inset-x-0 bottom-2.5 z-10 flex justify-center gap-1.5">
                    {photos.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`View photo ${idx + 1}`}
                        onClick={() => scrollToPhoto(idx)}
                        className={`h-1.5 rounded-full transition-opacity ${
                          idx === photoIndex ? 'w-5 bg-[#faf9f6] opacity-100' : 'w-1.5 bg-[#faf9f6] opacity-60'
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-3.5 overflow-y-auto p-4 sm:p-5">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {listing.moderationStatus === 'removed' && (
                      <span className="rounded-full border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--cs-danger-ink)]">
                        Removed by moderators
                      </span>
                    )}
                    {statusBadge && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}
                      >
                        {statusBadge.label}
                      </span>
                    )}
                    {typeBadge && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${typeBadge.className}`}
                      >
                        {typeBadge.label}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cs-indigo-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--cs-indigo-ink)]">
                      <Tag className="size-3" />
                      {CATEGORY_LABELS[listing.category]}
                    </span>
                    <span className="rounded-full bg-[var(--cs-surface-chip)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--cs-ink-secondary)]">
                      {listing.condition}
                    </span>
                  </div>

                  <h2 className="mt-2 break-words text-xl font-bold leading-snug tracking-tight text-[var(--cs-ink)]">
                    {listing.title}
                  </h2>

                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[var(--cs-ink-muted)]">
                    <Clock className="size-3.5 shrink-0" />
                    <span>Listed {formatRelativeTime(listing.createdAt)}</span>
                  </p>
                </div>

                <p className="shrink-0 text-xl font-bold tabular-nums text-[var(--cs-ink)] sm:text-2xl">
                  {formatDetailPrice(listing)}
                </p>
              </div>

              {listing.description ? (
                <div className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cs-ink-muted)]">
                    Description
                  </p>
                  <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-[var(--cs-ink-secondary)]">
                    {listing.description}
                  </p>
                </div>
              ) : (
                <p className="text-xs italic text-[var(--cs-ink-muted)]">
                  No additional description provided by the seller.
                </p>
              )}

              <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-3.5 text-xs">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      src={listing.sellerAvatarUrl}
                      name={listing.sellerName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-[var(--cs-ink-muted)]">Seller</p>
                      <p className="truncate font-semibold text-[var(--cs-ink)]">{sellerLine}</p>
                    </div>
                  </div>
                  <div className="flex min-w-0 items-center gap-2">
                    <MapPin className="size-4 shrink-0 text-[var(--cs-accent)]" />
                    <div className="min-w-0">
                      <p className="text-[var(--cs-ink-muted)]">Campus Meetup Spot</p>
                      <p className="truncate font-semibold text-[var(--cs-ink)]">{listing.meetupSpot}</p>
                    </div>
                  </div>
                </div>

                {!isOwner && (onReportListing || onBlockSeller) && (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--cs-border)] pt-2.5">
                    {onReportListing && (
                      <button
                        type="button"
                        onClick={() => onReportListing(listing)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cs-border)] bg-[var(--cs-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--cs-ink-secondary)] transition-transform hover:text-[var(--cs-ink)] active:scale-95"
                      >
                        <Flag className="size-3.5 text-[var(--cs-accent)]" />
                        Report
                      </button>
                    )}
                    {onBlockSeller && (
                      <button
                        type="button"
                        onClick={() => onBlockSeller(listing)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--cs-danger-ink)] transition-transform active:scale-95"
                      >
                        <Ban className="size-3.5" />
                        Block seller
                      </button>
                    )}
                  </div>
                )}
              </div>

              {listing.moderationStatus === 'removed' && (
                <div className="rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--cs-danger-ink)]">
                  <p className="font-semibold">Removed by moderators</p>
                  {listing.removedReason && (
                    <p className="mt-0.5 opacity-90">{listing.removedReason}</p>
                  )}
                </div>
              )}

              {isOwner && (
                <div className="rounded-2xl border border-[var(--cs-campus-indigo)]/25 bg-[var(--cs-indigo-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--cs-indigo-ink)]">
                  This is your listing
                </div>
              )}

              {messageError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
                >
                  {messageError}
                </div>
              )}

              <div className="flex min-w-0 flex-wrap items-center gap-2.5 pt-1 pb-[max(4px,env(safe-area-inset-bottom))]">
                <GlassButton
                  material="clear"
                  size="lg"
                  pull={false}
                  disabled={isSaving || isMessaging}
                  icon={
                    isSaving ? (
                      <Loader2 className="animate-spin text-[var(--cs-accent)]" />
                    ) : (
                      <Heart className={isSaved ? 'fill-[var(--cs-accent)] text-[var(--cs-accent)]' : ''} />
                    )
                  }
                  className="min-w-[120px] flex-1 justify-center"
                  onClick={() => onToggleSave(listing.id)}
                >
                  {isSaving
                    ? 'Saving...'
                    : isSaved
                      ? 'Saved'
                      : !isOwner && onMessageSeller
                        ? 'Save'
                        : 'Save to Wishlist'}
                </GlassButton>

                {!isOwner && onMessageSeller && listing.moderationStatus !== 'removed' && (
                  <GlassButton
                    material="tinted"
                    size="lg"
                    pull={false}
                    disabled={isMessaging}
                    icon={
                      isMessaging ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <MessageCircle />
                      )
                    }
                    className="min-w-[160px] flex-[1.3] justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                    onClick={() => onMessageSeller(listing)}
                  >
                    {isMessaging ? 'Opening...' : 'Message Seller'}
                  </GlassButton>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
