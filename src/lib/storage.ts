import type { PreparedListingImage } from '@/lib/image'
import { supabase, SUPABASE_CONFIG_ERROR } from '@/lib/supabase'

export const LISTING_IMAGES_BUCKET = 'listing-images'
export const AVATARS_BUCKET = 'avatars'

export interface UploadProgress {
  completed: number
  total: number
  percent: number
}

function makeObjectPath(userId: string, index: number, extension: string): string {
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${userId}/${Date.now()}-${index}-${randomSuffix}.${extension}`
}

/** Extract the storage object path from a Supabase Storage public URL for a given bucket. */
export function extractStoragePathFromPublicUrl(
  bucket: string,
  publicUrl: string,
): string | null {
  const marker = `/storage/v1/object/public/${bucket}/`
  const idx = publicUrl.indexOf(marker)
  if (idx === -1) return null
  const rawPath = publicUrl.slice(idx + marker.length).split('?')[0]
  if (!rawPath) return null
  try {
    return decodeURIComponent(rawPath)
  } catch {
    return rawPath
  }
}

/** Delete Storage objects belonging to a bucket using their public URLs. */
export async function deleteStorageFilesByPublicUrls(
  bucket: string,
  publicUrls: string[],
): Promise<{ error: string | null }> {
  if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
  const paths = publicUrls
    .map((url) => extractStoragePathFromPublicUrl(bucket, url))
    .filter((p): p is string => Boolean(p))

  if (paths.length === 0) {
    return { error: null }
  }

  const { error } = await supabase.storage.from(bucket).remove(paths)
  return { error: error ? error.message : null }
}

/**
 * Upload compressed listing photos into `<userId>/...` in the `listing-images` bucket
 * and return their public URLs in order.
 */
export async function uploadListingImages(
  userId: string,
  images: PreparedListingImage[],
  onProgress?: (progress: UploadProgress) => void,
): Promise<{ urls: string[]; error: string | null }> {
  if (images.length === 0) {
    return { urls: [], error: null }
  }
  if (!supabase) {
    return { urls: [], error: SUPABASE_CONFIG_ERROR }
  }

  const uploadedPaths: string[] = []
  const publicUrls: string[] = []
  const total = images.length

  onProgress?.({ completed: 0, total, percent: 5 })

  for (let i = 0; i < total; i++) {
    const img = images[i]
    const path = makeObjectPath(userId, i, img.extension)

    const { error: uploadError } = await supabase.storage
      .from(LISTING_IMAGES_BUCKET)
      .upload(path, img.blob, {
        contentType: img.contentType,
        cacheControl: '3600',
        upsert: false,
      })

    if (uploadError) {
      if (uploadedPaths.length > 0) {
        await supabase.storage.from(LISTING_IMAGES_BUCKET).remove(uploadedPaths)
      }
      return { urls: [], error: uploadError.message }
    }

    uploadedPaths.push(path)
    const { data: urlData } = supabase.storage
      .from(LISTING_IMAGES_BUCKET)
      .getPublicUrl(path)
    publicUrls.push(urlData.publicUrl)

    const completed = i + 1
    onProgress?.({
      completed,
      total,
      percent: Math.round((completed / total) * 100),
    })
  }

  return { urls: publicUrls, error: null }
}

/**
 * Upload a compressed avatar image into `<userId>/...` in the `avatars` bucket
 * and return its public URL.
 */
export async function uploadAvatarImage(
  userId: string,
  image: PreparedListingImage,
): Promise<{ url: string | null; error: string | null }> {
  if (!supabase) return { url: null, error: SUPABASE_CONFIG_ERROR }

  const path = makeObjectPath(userId, 0, image.extension)
  const { error: uploadError } = await supabase.storage
    .from(AVATARS_BUCKET)
    .upload(path, image.blob, {
      contentType: image.contentType,
      cacheControl: '3600',
      upsert: false,
    })

  if (uploadError) {
    return { url: null, error: uploadError.message }
  }

  const { data } = supabase.storage.from(AVATARS_BUCKET).getPublicUrl(path)
  return { url: data.publicUrl, error: null }
}
