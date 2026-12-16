import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Camera, ImagePlus, IndianRupee, MapPin, Tag, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { ListingCard } from '@/components/marketplace/ListingCard'
import { useAuth } from '@/context/AuthContext'
import { resolveImageUrl } from '@/lib/image-url'
import { formatSupabaseError } from '@/lib/error-formatting'
import { CAMPUSES } from '@/data/campuses'
import { prepareListingImage, type PreparedListingImage } from '@/lib/image'
import { createListing, updateListing } from '@/lib/listings'
import {
  deleteStorageFilesByPublicUrls,
  LISTING_IMAGES_BUCKET,
  uploadListingImages,
  type UploadProgress,
} from '@/lib/storage'
import type {
  CampusId,
  Listing,
  ListingCategory,
  ListingCondition,
  ListingType,
} from '@/types/marketplace'

interface SellPageProps {
  campusId: CampusId
  editingListing?: Listing | null
  onCreated: (listing: Listing, mode: 'create' | 'edit') => void
  onCancel: () => void
}

type SellCategory = Exclude<ListingCategory, 'all'>

interface SelectedPhoto extends PreparedListingImage {
  id: string
}

const MAX_PHOTOS = 4

const LISTING_TYPE_OPTIONS: { value: ListingType; label: string }[] = [
  { value: 'sell', label: 'Sell' },
  { value: 'exchange', label: 'Exchange' },
  { value: 'free', label: 'Free' },
]

const CATEGORY_OPTIONS: { value: SellCategory; label: string }[] = [
  { value: 'books', label: 'Course Books' },
  { value: 'tech', label: 'Campus Tech' },
  { value: 'dorm', label: 'Hostel & Dorm' },
  { value: 'gear', label: 'Lab & Gear' },
]

const CONDITION_OPTIONS: { value: ListingCondition; label: string }[] = [
  { value: 'Like New', label: 'Like New' },
  { value: 'Good', label: 'Good' },
  { value: 'Fair', label: 'Fair' },
]

const MEETUP_SUGGESTIONS = [
  'Main Canteen',
  'Central Library',
  'CS Quadrangle',
  'ECE Block Steps',
  'Hostel Gate',
]

export function SellPage({ campusId, editingListing = null, onCreated, onCancel }: SellPageProps) {
  const { user, profile, isConfigured } = useAuth()
  const isEditing = Boolean(editingListing)
  const activeCampusId = editingListing?.campusId ?? profile?.collegeId ?? campusId
  const campus = CAMPUSES.find((c) => c.id === activeCampusId) ?? CAMPUSES[0]

  const galleryInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const photosRef = useRef<SelectedPhoto[]>([])

  const [listingType, setListingType] = useState<ListingType>(editingListing?.listingType ?? 'sell')
  const [title, setTitle] = useState(editingListing?.title ?? '')
  const [category, setCategory] = useState<SellCategory | ''>(editingListing?.category ?? '')
  const [price, setPrice] = useState(() => {
    if (!editingListing || editingListing.listingType === 'free') return ''
    if (editingListing.listingType === 'exchange' && editingListing.priceInr === 0) return ''
    return String(editingListing.priceInr)
  })
  const [condition, setCondition] = useState<ListingCondition>(editingListing?.condition ?? 'Like New')
  const [meetupSpot, setMeetupSpot] = useState(editingListing?.meetupSpot ?? 'Main Canteen')
  const [description, setDescription] = useState(editingListing?.description ?? '')
  const [existingUrls, setExistingUrls] = useState<string[]>(editingListing?.imageUrls ?? [])
  const [photos, setPhotos] = useState<SelectedPhoto[]>([])
  const [processingPhotos, setProcessingPhotos] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{
    title?: string
    category?: string
    price?: string
    meetupSpot?: string
  }>({})
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    photosRef.current = photos
  }, [photos])

  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl))
    }
  }, [])

  const totalPhotosCount = existingUrls.length + photos.length

  const handlePhotoSelection = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return

    const remaining = MAX_PHOTOS - totalPhotosCount
    if (remaining <= 0) {
      setErrorMsg(`You can add up to ${MAX_PHOTOS} photos per listing.`)
      e.target.value = ''
      return
    }

    const picked = Array.from(fileList).slice(0, remaining)
    const skippedCount = fileList.length - picked.length

    setErrorMsg(null)
    setProcessingPhotos(true)
    const prepared: SelectedPhoto[] = []

    try {
      for (let i = 0; i < picked.length; i++) {
        const result = await prepareListingImage(picked[i])
        prepared.push({
          ...result,
          id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        })
      }
      setPhotos((prev) => [...prev, ...prepared])
      if (skippedCount > 0) {
        setErrorMsg(`Added ${prepared.length} photo(s). Maximum ${MAX_PHOTOS} photos allowed.`)
      }
    } catch (err) {
      prepared.forEach((p) => URL.revokeObjectURL(p.previewUrl))
      setErrorMsg(err instanceof Error ? err.message : 'Could not process selected photo.')
    } finally {
      setProcessingPhotos(false)
      e.target.value = ''
    }
  }

  const handleRemoveExistingUrl = (urlToRemove: string) => {
    setExistingUrls((prev) => prev.filter((url) => url !== urlToRemove))
  }

  const handleRemoveNewPhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((p) => p.id !== id)
    })
  }

  const validateForm = (): boolean => {
    const nextErrors: typeof fieldErrors = {}
    const cleanTitle = title.trim()
    const cleanMeetup = meetupSpot.trim()

    if (cleanTitle.length < 3) {
      nextErrors.title = 'Please enter an item title (at least 3 characters).'
    }
    if (!category) {
      nextErrors.category = 'Please choose a category so students can find your item.'
    }
    if (listingType === 'sell') {
      const numericPrice = Number(price)
      if (price.trim() === '' || !Number.isFinite(numericPrice) || numericPrice <= 0) {
        nextErrors.price = 'Enter a selling price above ₹0, or switch to Free.'
      }
    } else if (listingType === 'exchange' && price.trim() !== '') {
      const numericPrice = Number(price)
      if (!Number.isFinite(numericPrice) || numericPrice < 0) {
        nextErrors.price = 'Enter ₹0 or a valid estimated value.'
      }
    }
    if (cleanMeetup.length < 2) {
      nextErrors.meetupSpot = 'Add a campus meetup spot (e.g. Main Canteen).'
    }

    setFieldErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!user) {
      setErrorMsg('Please sign in to publish a listing.')
      return
    }

    if (editingListing && editingListing.sellerId !== user.id) {
      setErrorMsg('Only the seller can edit this listing.')
      return
    }

    if (!validateForm() || !category) {
      setErrorMsg('Please fix the highlighted fields before saving.')
      return
    }

    const numericPrice =
      listingType === 'free' ? 0 : Math.max(0, Math.round(Number(price) || 0))

    setSubmitting(true)
    setUploadProgress(null)

    try {
      let uploadedUrls: string[] = []
      if (photos.length > 0) {
        const uploadRes = await uploadListingImages(user.id, photos, setUploadProgress)
        if (uploadRes.error) {
          setErrorMsg(
            `Photo upload failed: ${formatSupabaseError(uploadRes.error)}. Make sure supabase/storage.sql has been run in your Supabase SQL Editor.`,
          )
          setSubmitting(false)
          setUploadProgress(null)
          return
        }
        uploadedUrls = uploadRes.urls
      }

      const finalImageUrls = [...existingUrls, ...uploadedUrls]

      if (editingListing) {
        const result = await updateListing(editingListing.id, user.id, {
          title: title.trim(),
          description,
          category,
          listingType,
          priceInr: numericPrice,
          condition,
          meetupSpot: meetupSpot.trim(),
          imageUrls: finalImageUrls,
        })

        if (result.error || !result.data) {
          setErrorMsg(`${formatSupabaseError(result.error ?? null)}Could not update listing.`)
          setSubmitting(false)
          setUploadProgress(null)
          return
        }

        const removedUrls = editingListing.imageUrls.filter(
          (url) => !existingUrls.includes(url),
        )
        if (removedUrls.length > 0) {
          await deleteStorageFilesByPublicUrls(LISTING_IMAGES_BUCKET, removedUrls)
        }

        onCreated(result.data, 'edit')
        return
      }

      const result = await createListing({
        sellerId: user.id,
        collegeId: activeCampusId,
        title: title.trim(),
        description,
        category,
        listingType,
        priceInr: numericPrice,
        condition,
        meetupSpot: meetupSpot.trim(),
        imageUrls: finalImageUrls,
      })

      if (result.error || !result.data) {
        setErrorMsg(`${formatSupabaseError(result.error ?? null)}Could not publish listing.`)
        setSubmitting(false)
        setUploadProgress(null)
        return
      }

      onCreated(result.data, 'create')
    } catch (err) {
      setErrorMsg(formatSupabaseError(err instanceof Error ? err.message : 'Something went wrong while saving.'))
      setSubmitting(false)
      setUploadProgress(null)
    }
  }

  const combinedPreviewUrls = useMemo(
    () => [...existingUrls, ...photos.map((p) => p.previewUrl)],
    [existingUrls, photos],
  )

  const previewListing: Listing = useMemo(
    () => ({
      id: editingListing?.id ?? 'preview-card',
      sellerId: user?.id ?? 'preview',
      campusId: activeCampusId,
      title: title.trim() || 'Your listing title will appear here',
      description: description.trim() || null,
      sellerName: profile?.fullName?.trim() || 'You',
      sellerDept: profile?.department ?? null,
      sellerSemester: profile?.semester ?? null,
      sellerAvatarUrl: profile?.avatarUrl ?? null,
      category: category || 'books',
      listingType,
      priceInr: listingType === 'free' ? 0 : Math.max(0, Math.round(Number(price) || 0)),
      condition,
      meetupSpot: meetupSpot.trim() || 'Campus Meetup',
      imageUrl: combinedPreviewUrls[0] ?? null,
      imageUrls: combinedPreviewUrls,
      status: editingListing?.status ?? 'active',
      createdAt: editingListing?.createdAt ?? new Date().toISOString(),
    }),
    [
      activeCampusId,
      category,
      combinedPreviewUrls,
      condition,
      description,
      editingListing,
      listingType,
      meetupSpot,
      price,
      profile?.avatarUrl,
      profile?.department,
      profile?.fullName,
      profile?.semester,
      title,
      user?.id,
    ],
  )

  return (
    <div className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-5 overflow-hidden rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 shadow-[var(--cs-shadow-card)] sm:p-6">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cs-accent)]">
            {isEditing ? `Edit Listing · ${campus.shortName}` : `Seller Studio · ${campus.shortName}`}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--cs-ink)]">
            {isEditing ? 'Update Your Listing' : 'List an Item on Campus'}
          </h1>
          <p className="mt-1 break-words text-xs text-[var(--cs-ink-muted)]">
            Posting as <strong className="text-[var(--cs-ink)]">{profile?.fullName || 'Student'}</strong>
            {profile?.department ? ` · ${profile.department}` : ''}
            {profile?.semester ? ` · Sem ${profile.semester}` : ''}
          </p>
        </div>

        <GlassButton material="clear" size="sm" className="shrink-0" onClick={onCancel} disabled={submitting}>
          Cancel
        </GlassButton>
      </div>

      <form noValidate onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="px-1 text-xs font-semibold text-[var(--cs-ink)]">Listing Type</span>
          <div className="no-scrollbar max-w-full overflow-x-auto">
            <GlassTabs<ListingType>
              aria-label="Listing type"
              size="md"
              value={listingType}
              onValueChange={(next) => {
                setListingType(next)
                setFieldErrors((prev) => ({ ...prev, price: undefined }))
              }}
              options={LISTING_TYPE_OPTIONS}
              className="w-full justify-between sm:w-fit"
            />
          </div>
        </div>

        <Field name="title" invalid={Boolean(fieldErrors.title)} className="flex flex-col gap-1.5">
          <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
            Item Title <span className="text-[var(--cs-accent)]">*</span>
          </FieldLabel>
          <GlassInput
            size="lg"
            type="text"
            maxLength={90}
            placeholder="e.g. Casio fx-991CW Scientific Calculator"
            value={title}
            onValueChange={(val) => {
              setTitle(val)
              if (fieldErrors.title) setFieldErrors((prev) => ({ ...prev, title: undefined }))
            }}
            start={<Tag />}
            className="w-full"
          />
          {fieldErrors.title && (
            <p className="px-1 text-xs font-medium text-[var(--cs-danger)]">{fieldErrors.title}</p>
          )}
        </Field>

        <div className={`grid grid-cols-1 gap-4 ${listingType === 'free' ? '' : 'sm:grid-cols-2'}`}>
          <div className="flex flex-col gap-1.5">
            <GlassSelect
              label={
                <span>
                  Category <span className="text-[var(--cs-accent)]">*</span>
                </span>
              }
              placeholder="Select a category"
              options={CATEGORY_OPTIONS}
              value={category || null}
              onValueChange={(next) => {
                setCategory((next as SellCategory | null) ?? '')
                if (fieldErrors.category) {
                  setFieldErrors((prev) => ({ ...prev, category: undefined }))
                }
              }}
              className="w-full"
            />
            {fieldErrors.category && (
              <p className="px-1 text-xs font-medium text-[var(--cs-danger)]">{fieldErrors.category}</p>
            )}
          </div>

          {listingType !== 'free' && (
            <Field name="price" invalid={Boolean(fieldErrors.price)} className="flex flex-col gap-2">
              <FieldLabel className="text-sm font-medium text-[var(--cs-ink)]">
                {listingType === 'sell' ? (
                  <>
                    Price (INR) <span className="text-[var(--cs-accent)]">*</span>
                  </>
                ) : (
                  'Estimated Value (INR, optional)'
                )}
              </FieldLabel>
              <GlassInput
                size="lg"
                type="number"
                min={0}
                step={1}
                placeholder={listingType === 'sell' ? 'e.g. 650' : '0 for straight swap'}
                value={price}
                onValueChange={(val) => {
                  setPrice(val)
                  if (fieldErrors.price) setFieldErrors((prev) => ({ ...prev, price: undefined }))
                }}
                start={<IndianRupee />}
                className="w-full"
              />
              {fieldErrors.price && (
                <p className="px-1 text-xs font-medium text-[var(--cs-danger)]">{fieldErrors.price}</p>
              )}
            </Field>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="px-1 text-xs font-semibold text-[var(--cs-ink)]">Condition</span>
          <div className="no-scrollbar max-w-full overflow-x-auto">
            <GlassTabs<ListingCondition>
              aria-label="Item condition"
              size="md"
              value={condition}
              onValueChange={setCondition}
              options={CONDITION_OPTIONS}
              className="w-full justify-between sm:w-fit"
            />
          </div>
        </div>

        <Field
          name="meetupSpot"
          invalid={Boolean(fieldErrors.meetupSpot)}
          className="flex flex-col gap-1.5"
        >
          <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
            Campus Meetup Spot <span className="text-[var(--cs-accent)]">*</span>
          </FieldLabel>
          <GlassInput
            size="lg"
            type="text"
            placeholder="Where on campus will you hand this over?"
            value={meetupSpot}
            onValueChange={(val) => {
              setMeetupSpot(val)
              if (fieldErrors.meetupSpot) {
                setFieldErrors((prev) => ({ ...prev, meetupSpot: undefined }))
              }
            }}
            start={<MapPin />}
            className="w-full"
          />
          {fieldErrors.meetupSpot && (
            <p className="px-1 text-xs font-medium text-[var(--cs-danger)]">{fieldErrors.meetupSpot}</p>
          )}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {MEETUP_SUGGESTIONS.map((spot) => (
              <button
                key={spot}
                type="button"
                onClick={() => {
                  setMeetupSpot(spot)
                  if (fieldErrors.meetupSpot) {
                    setFieldErrors((prev) => ({ ...prev, meetupSpot: undefined }))
                  }
                }}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  meetupSpot === spot
                    ? 'bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]'
                    : 'bg-[var(--cs-surface-chip)] text-[var(--cs-ink-secondary)] hover:bg-[var(--cs-surface-chip-hover)]'
                }`}
              >
                {spot}
              </button>
            ))}
          </div>
        </Field>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="sell-description"
            className="px-1 text-xs font-semibold text-[var(--cs-ink)]"
          >
            Description (optional)
          </label>
          <textarea
            id="sell-description"
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mention edition, accessories, battery health, or preferred meetup timings..."
            className="w-full min-w-0 rounded-2xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-muted)] px-4 py-3 text-[16px] text-[var(--cs-ink)] placeholder:text-[var(--cs-ink-muted)]/75 focus:border-[var(--cs-campus-indigo)] focus:bg-[var(--cs-surface)] focus:outline-none"
          />
        </div>

        {/* Real Photo Upload Picker (Camera or Gallery, up to 4 photos) */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-[var(--cs-ink)]">
              Photos (optional · up to {MAX_PHOTOS})
            </span>
            <span className="text-[11px] font-medium tabular-nums text-[var(--cs-ink-muted)]">
              {totalPhotosCount}/{MAX_PHOTOS} selected
            </span>
          </div>

          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handlePhotoSelection}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handlePhotoSelection}
          />

          <div className="flex flex-wrap gap-2">
            <GlassButton
              type="button"
              material="clear"
              size="md"
              icon={<ImagePlus />}
              disabled={totalPhotosCount >= MAX_PHOTOS || processingPhotos || submitting}
              onClick={() => galleryInputRef.current?.click()}
            >
              {processingPhotos ? 'Optimizing...' : 'Choose Photos'}
            </GlassButton>

            <GlassButton
              type="button"
              material="clear"
              size="md"
              icon={<Camera />}
              disabled={totalPhotosCount >= MAX_PHOTOS || processingPhotos || submitting}
              onClick={() => cameraInputRef.current?.click()}
            >
              Take Photo
            </GlassButton>
          </div>

          <p className="px-1 text-[11px] text-[var(--cs-ink-muted)]">
            Photos are resized to 1200px max and compressed before upload. No photo uses a category card placeholder.
          </p>

          {totalPhotosCount > 0 && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {existingUrls.map((url, index) => (
                <div
                  key={`existing-${url}`}
                  className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)]"
                >
                  <img
                    src={resolveImageUrl(url) ?? url}
                    alt={`Existing listing photo ${index + 1}`}
                    className="h-full w-full object-cover"
                  />
                  {index === 0 && (
                    <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[#171615]/85 px-2 py-0.5 text-[10px] font-semibold text-[#faf9f6]">
                      Cover
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove existing photo ${index + 1}`}
                    disabled={submitting}
                    onClick={() => handleRemoveExistingUrl(url)}
                    className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full border border-[var(--cs-border)] bg-[var(--cs-surface)]/95 text-[var(--cs-ink)] shadow-sm transition-transform active:scale-90 disabled:opacity-50"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}

              {photos.map((photo, index) => {
                const displayIndex = existingUrls.length + index
                return (
                  <div
                    key={photo.id}
                    className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)]"
                  >
                    <img
                      src={photo.previewUrl}
                      alt={`Selected item photo ${displayIndex + 1}`}
                      className="h-full w-full object-cover"
                    />
                    {displayIndex === 0 && (
                      <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[#171615]/85 px-2 py-0.5 text-[10px] font-semibold text-[#faf9f6]">
                        Cover
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove photo ${displayIndex + 1}`}
                      disabled={submitting}
                      onClick={() => handleRemoveNewPhoto(photo.id)}
                      className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full border border-[var(--cs-border)] bg-[var(--cs-surface)]/95 text-[var(--cs-ink)] shadow-sm transition-transform active:scale-90 disabled:opacity-50"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Normal-width Live Card Preview */}
        <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-3.5 sm:p-4">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cs-ink-muted)]">
              Live Card Preview
            </p>
            <span className="text-[11px] text-[var(--cs-ink-muted)]">
              Shown as buyers see it in Discover
            </span>
          </div>
          <div className="mx-auto w-full max-w-[230px] min-w-0">
            <ListingCard
              listing={previewListing}
              isSaved={false}
              onToggleSave={() => {}}
              onSelect={() => {}}
            />
          </div>
        </div>

        {uploadProgress && (
          <div className="flex flex-col gap-1.5 rounded-2xl border border-[var(--cs-campus-indigo)]/25 bg-[var(--cs-indigo-soft)] p-3">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--cs-indigo-ink)]">
              <span>
                Uploading photos ({uploadProgress.completed}/{uploadProgress.total})
              </span>
              <span className="tabular-nums">{uploadProgress.percent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cs-surface)]">
              <div
                className="h-full rounded-full bg-[var(--cs-campus-indigo)] transition-[width] duration-200"
                style={{ width: `${uploadProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl border border-[var(--cs-danger-border)] bg-[var(--cs-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--cs-danger-ink)]"
          >
            {errorMsg}
          </div>
        )}

        <GlassButton
          type="submit"
          material="tinted"
          size="lg"
          disabled={submitting || processingPhotos || !isConfigured}
          className="mt-1 w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
        >
          {submitting
            ? uploadProgress
              ? `Uploading (${uploadProgress.percent}%)...`
              : isEditing
                ? 'Saving changes...'
                : 'Publishing listing...'
            : isEditing
              ? 'Save Changes'
              : `Publish to ${campus.shortName}`}
        </GlassButton>
      </form>
    </div>
  )
}
