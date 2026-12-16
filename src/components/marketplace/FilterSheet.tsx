import { AnimatePresence, motion } from 'framer-motion'
import { IndianRupee, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import type { ListingCondition, ListingType } from '@/types/marketplace'

export interface FilterSheetValues {
  minPriceInr: number | null
  maxPriceInr: number | null
  condition: ListingCondition | null
  listingType: ListingType | null
}

interface FilterSheetProps {
  open: boolean
  values: FilterSheetValues
  onClose: () => void
  onApply: (next: FilterSheetValues) => void
  onClearAll: () => void
}

const CONDITIONS: ListingCondition[] = ['Like New', 'Good', 'Fair']
const LISTING_TYPES: { value: ListingType; label: string }[] = [
  { value: 'sell', label: 'Sell' },
  { value: 'exchange', label: 'Exchange' },
  { value: 'free', label: 'Free' },
]

export function FilterSheet({
  open,
  values,
  onClose,
  onApply,
  onClearAll,
}: FilterSheetProps) {
  const [minText, setMinText] = useState('')
  const [maxText, setMaxText] = useState('')
  const [condition, setCondition] = useState<ListingCondition | null>(null)
  const [listingType, setListingType] = useState<ListingType | null>(null)
  const [rangeError, setRangeError] = useState<string | null>(null)
  const [animating, setAnimating] = useState(false)

  useEffect(() => {
    if (!open) return
    setMinText(values.minPriceInr !== null ? String(values.minPriceInr) : '')
    setMaxText(values.maxPriceInr !== null ? String(values.maxPriceInr) : '')
    setCondition(values.condition)
    setListingType(values.listingType)
    setRangeError(null)
  }, [open, values])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (typeof document === 'undefined') return null

  const parsePrice = (raw: string): number | null => {
    const trimmed = raw.trim()
    if (!trimmed) return null
    const n = Number(trimmed)
    if (!Number.isFinite(n) || n < 0) return null
    return Math.round(n)
  }

  const handleApply = () => {
    const minVal = parsePrice(minText)
    const maxVal = parsePrice(maxText)

    if (minText.trim() !== '' && minVal === null) {
      setRangeError('Minimum price must be ₹0 or more.')
      return
    }
    if (maxText.trim() !== '' && maxVal === null) {
      setRangeError('Maximum price must be ₹0 or more.')
      return
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      setRangeError('Minimum price cannot be greater than maximum price.')
      return
    }

    setRangeError(null)
    onApply({
      minPriceInr: minVal,
      maxPriceInr: maxVal,
      condition,
      listingType,
    })
    onClose()
  }

  const handleClear = () => {
    setMinText('')
    setMaxText('')
    setCondition(null)
    setListingType(null)
    setRangeError(null)
    onClearAll()
    onClose()
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Filter campus listings"
          data-page-transitioning={animating ? 'true' : undefined}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="fixed inset-0 z-50 flex w-full max-w-full items-end justify-center bg-[var(--cs-scrim)] sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            onAnimationStart={() => setAnimating(true)}
            onAnimationComplete={() => setAnimating(false)}
            className="flex max-h-[88dvh] w-full max-w-md min-w-0 flex-col overflow-hidden rounded-t-3xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] shadow-[var(--cs-shadow-elevated)] will-change-transform sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--cs-border)] px-5 py-4">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[var(--cs-ink)]">
                  Filters
                </h2>
                <p className="text-xs text-[var(--cs-ink-muted)]">
                  Refine listings by price, condition, and type
                </p>
              </div>
              <button
                type="button"
                aria-label="Close filters"
                onClick={onClose}
                className="flex size-9 items-center justify-center rounded-full bg-[var(--cs-surface-chip)] text-[var(--cs-ink)] transition-transform active:scale-95"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex min-w-0 flex-col gap-5 overflow-y-auto p-5">
              {/* Price Range */}
              <div className="flex min-w-0 flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cs-ink-muted)]">
                  Price Range (INR)
                </span>
                <div className="grid min-w-0 grid-cols-2 gap-3">
                  <GlassInput
                    size="lg"
                    type="number"
                    min={0}
                    step={1}
                    aria-label="Minimum price in INR"
                    placeholder="Min ₹"
                    value={minText}
                    onValueChange={(v) => {
                      setMinText(v)
                      if (rangeError) setRangeError(null)
                    }}
                    start={<IndianRupee />}
                    className="w-full"
                  />
                  <GlassInput
                    size="lg"
                    type="number"
                    min={0}
                    step={1}
                    aria-label="Maximum price in INR"
                    placeholder="Max ₹"
                    value={maxText}
                    onValueChange={(v) => {
                      setMaxText(v)
                      if (rangeError) setRangeError(null)
                    }}
                    start={<IndianRupee />}
                    className="w-full"
                  />
                </div>
                {rangeError && (
                  <p className="text-xs font-medium text-[var(--cs-danger)]">{rangeError}</p>
                )}
              </div>

              {/* Condition */}
              <div className="flex min-w-0 flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cs-ink-muted)]">
                  Condition
                </span>
                <div className="flex flex-wrap gap-2">
                  {CONDITIONS.map((item) => {
                    const selected = condition === item
                    return (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setCondition(selected ? null : item)}
                        className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                          selected
                            ? 'bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]'
                            : 'bg-[var(--cs-surface-chip)] text-[var(--cs-ink)] hover:bg-[var(--cs-surface-chip-hover)]'
                        }`}
                      >
                        {item}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Listing Type */}
              <div className="flex min-w-0 flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cs-ink-muted)]">
                  Listing Type
                </span>
                <div className="flex flex-wrap gap-2">
                  {LISTING_TYPES.map((item) => {
                    const selected = listingType === item.value
                    return (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setListingType(selected ? null : item.value)
                        }
                        className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                          selected
                            ? 'bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]'
                            : 'bg-[var(--cs-surface-chip)] text-[var(--cs-ink)] hover:bg-[var(--cs-surface-chip-hover)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 border-t border-[var(--cs-border)] px-5 pt-3.5 pb-[max(16px,env(safe-area-inset-bottom))]">
              <GlassButton
                material="clear"
                size="lg"
                pull={false}
                className="flex-1 justify-center"
                onClick={handleClear}
              >
                Clear all
              </GlassButton>
              <GlassButton
                material="tinted"
                size="lg"
                pull={false}
                className="flex-[1.5] justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
                onClick={handleApply}
              >
                Apply Filters
              </GlassButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
