const configuredSupabaseOrigin = (() => {
  const value = import.meta.env.VITE_SUPABASE_URL?.trim()
  if (!value) return null
  try {
    return new URL(value).origin
  } catch {
    return null
  }
})()

/** Repoints persisted Supabase Storage URLs to the currently configured project. */
export function resolveImageUrl(url: string | null | undefined): string | null {
  if (!url) return null
  if (!configuredSupabaseOrigin || typeof URL === 'undefined') return url

  try {
    const parsed = new URL(url)
    const isSupabaseStorageUrl =
      parsed.hostname.endsWith('.supabase.co') &&
      parsed.pathname.includes('/storage/v1/object/')
    if (!isSupabaseStorageUrl) return url
    parsed.protocol = new URL(configuredSupabaseOrigin).protocol
    parsed.host = new URL(configuredSupabaseOrigin).host
    return parsed.toString()
  } catch {
    return url
  }
}
