const LISTING_IMAGE_MAX_DIM = 1200
const AVATAR_IMAGE_MAX_DIM = 512
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

export interface PreparedListingImage {
  blob: Blob
  contentType: 'image/webp' | 'image/jpeg'
  extension: 'webp' | 'jpg'
  previewUrl: string
  width: number
  height: number
}

function loadHtmlImage(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not read the selected image.'))
    img.src = objectUrl
  })
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality)
  })
}

async function prepareCompressedImage(
  file: File,
  maxDimension: number,
): Promise<PreparedListingImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" is not a supported image file.`)
  }

  const sourceUrl = URL.createObjectURL(file)
  let bitmap: ImageBitmap | null = null
  let htmlImg: HTMLImageElement | null = null

  try {
    let srcWidth = 0
    let srcHeight = 0

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file)
        srcWidth = bitmap.width
        srcHeight = bitmap.height
      } catch {
        htmlImg = await loadHtmlImage(sourceUrl)
        srcWidth = htmlImg.naturalWidth
        srcHeight = htmlImg.naturalHeight
      }
    } else {
      htmlImg = await loadHtmlImage(sourceUrl)
      srcWidth = htmlImg.naturalWidth
      srcHeight = htmlImg.naturalHeight
    }

    if (!srcWidth || !srcHeight) {
      throw new Error(`Could not read dimensions for "${file.name}".`)
    }

    const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight))
    const targetWidth = Math.max(1, Math.round(srcWidth * scale))
    const targetHeight = Math.max(1, Math.round(srcHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Image compression is unavailable in this browser.')
    }

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight)
    } else if (htmlImg) {
      ctx.drawImage(htmlImg, 0, 0, targetWidth, targetHeight)
    }

    let blob = await canvasToBlob(canvas, 'image/webp', 0.82)
    let contentType: 'image/webp' | 'image/jpeg' = 'image/webp'
    let extension: 'webp' | 'jpg' = 'webp'

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.84)
      contentType = 'image/jpeg'
      extension = 'jpg'
    }

    if (!blob) {
      throw new Error(`Failed to compress "${file.name}".`)
    }

    if (blob.size > MAX_UPLOAD_BYTES) {
      const tighter = await canvasToBlob(canvas, 'image/jpeg', 0.72)
      if (!tighter || tighter.size > MAX_UPLOAD_BYTES) {
        throw new Error(`"${file.name}" exceeds the 5 MB limit even after compression.`)
      }
      blob = tighter
      contentType = 'image/jpeg'
      extension = 'jpg'
    }

    const previewUrl = URL.createObjectURL(blob)
    return {
      blob,
      contentType,
      extension,
      previewUrl,
      width: targetWidth,
      height: targetHeight,
    }
  } finally {
    bitmap?.close()
    URL.revokeObjectURL(sourceUrl)
  }
}

/** Resize and compress a listing photo to max 1200px WebP/JPEG. */
export function prepareListingImage(file: File): Promise<PreparedListingImage> {
  return prepareCompressedImage(file, LISTING_IMAGE_MAX_DIM)
}

/** Resize and compress a profile avatar to max 512px WebP/JPEG. */
export function prepareAvatarImage(file: File): Promise<PreparedListingImage> {
  return prepareCompressedImage(file, AVATAR_IMAGE_MAX_DIM)
}
