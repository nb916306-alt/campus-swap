import { UserCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { resolveImageUrl } from '@/lib/image-url'

interface UserAvatarProps {
  src?: string | null
  name?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_CLASSES = {
  sm: 'size-8 text-xs',
  md: 'size-10 text-sm',
  lg: 'size-14 text-base',
}

function getInitials(name?: string | null): string {
  const clean = name?.trim() ?? ''
  if (!clean) return ''
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function UserAvatar({
  src,
  name,
  size = 'md',
  className = '',
}: UserAvatarProps) {
  const [imgError, setImgError] = useState(false)

  useEffect(() => {
    setImgError(false)
  }, [src])

  const initials = getInitials(name)
  const imageSrc = resolveImageUrl(src)

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--cs-indigo-soft)] font-bold text-[var(--cs-indigo-ink)]',
        SIZE_CLASSES[size],
        className,
      )}
    >
      {imageSrc && !imgError ? (
        <img
          src={imageSrc}
          alt={name ? `${name} avatar` : 'Profile photo'}
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : initials ? (
        <span>{initials}</span>
      ) : (
        <UserCheck className="size-1/2" />
      )}
    </div>
  )
}
