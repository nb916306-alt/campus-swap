import { BookOpen, Cpu, Lamp, Wrench } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { resolveImageUrl } from '@/lib/image-url'
import type { Listing } from '@/types/marketplace'

interface ProductImageProps {
  src: string | null
  alt: string
  category: Listing['category']
  compact?: boolean
  className?: string
}

const FALLBACK_META: Record<
  Listing['category'],
  { label: string; Icon: typeof BookOpen; bg: string; iconColor: string }
> = {
  books: {
    label: 'Course Books',
    Icon: BookOpen,
    bg: 'from-sky-100 to-indigo-50 dark:from-sky-950/80 dark:to-indigo-950/80',
    iconColor: 'text-indigo-600 dark:text-indigo-300',
  },
  tech: {
    label: 'Campus Tech',
    Icon: Cpu,
    bg: 'from-amber-100 to-orange-50 dark:from-amber-950/75 dark:to-orange-950/80',
    iconColor: 'text-orange-600 dark:text-orange-300',
  },
  dorm: {
    label: 'Hostel & Dorm',
    Icon: Lamp,
    bg: 'from-rose-100 to-orange-50 dark:from-rose-950/75 dark:to-orange-950/80',
    iconColor: 'text-rose-600 dark:text-rose-300',
  },
  gear: {
    label: 'Lab & Gear',
    Icon: Wrench,
    bg: 'from-emerald-100 to-teal-50 dark:from-emerald-950/75 dark:to-teal-950/80',
    iconColor: 'text-emerald-600 dark:text-emerald-300',
  },
}

export const ProductImage = memo(function ProductImage({
  src,
  alt,
  category,
  compact = false,
  className = '',
}: ProductImageProps) {
  const [hasError, setHasError] = useState(false)
  const imageSrc = resolveImageUrl(src)
  const fallback = FALLBACK_META[category]
  const FallbackIcon = fallback.Icon

  useEffect(() => {
    setHasError(false)
  }, [src])

  return (
    <div
      className={cn(
        'relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-gradient-to-br',
        fallback.bg,
        className,
      )}
    >
      {hasError || !imageSrc ? (
        compact ? (
          <div className="flex h-full w-full items-center justify-center">
            <FallbackIcon className={`size-4 ${fallback.iconColor}`} />
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center">
            <div className="flex size-11 items-center justify-center rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)]/85 shadow-sm">
              <FallbackIcon className={`size-5 ${fallback.iconColor}`} />
            </div>
            <span className="text-[11px] font-medium text-[var(--cs-ink-secondary)]">
              {fallback.label}
            </span>
          </div>
        )
      ) : (
        <img
          src={imageSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setHasError(true)}
          className="block h-full w-full object-cover [@media(hover:hover)]:transition-transform [@media(hover:hover)]:duration-200 [@media(hover:hover)]:group-hover:scale-[1.03]"
        />
      )}
    </div>
  )
})
