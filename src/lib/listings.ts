import { deleteStorageFilesByPublicUrls, LISTING_IMAGES_BUCKET } from '@/lib/storage'
import { supabase, SUPABASE_CONFIG_ERROR } from '@/lib/supabase'
import { Cooldown } from '@/lib/cooldown'
import type {
  CampusId,
  Listing,
  ListingCategory,
  ListingCondition,
  ListingStatus,
  ListingType,
} from '@/types/marketplace'

interface RawSellerProfile {
  full_name: string | null
  department: string | null
  semester: number | null
  avatar_url?: string | null
}

interface RawListingRow {
  id: string
  seller_id: string
  college_id: string
  title: string
  description: string | null
  category: string
  listing_type?: string | null
  price_inr: number
  condition: string
  meetup_spot: string
  image_url: string | null
  image_urls?: string[] | null
  status: string
  moderation_status?: string | null
  removed_reason?: string | null
  created_at: string
  profiles: RawSellerProfile | RawSellerProfile[] | null
}

function normalizeImageUrls(row: RawListingRow): string[] {
  const arr = Array.isArray(row.image_urls)
    ? row.image_urls.filter((url): url is string => typeof url === 'string' && url.trim().length > 0)
    : []
  if (arr.length > 0) return arr
  return row.image_url && row.image_url.trim().length > 0 ? [row.image_url.trim()] : []
}

function normalizeListingType(value?: string | null): ListingType {
  if (value === 'exchange' || value === 'free') return value
  return 'sell'
}

function mapListingRow(row: RawListingRow): Listing {
  const joined = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
  const sellerName = joined?.full_name?.trim() || 'Campus Student'
  const imageUrls = normalizeImageUrls(row)

  return {
    id: row.id,
    sellerId: row.seller_id,
    campusId: row.college_id as CampusId,
    title: row.title,
    description: row.description,
    sellerName,
    sellerDept: joined?.department ?? null,
    sellerSemester: joined?.semester ?? null,
    sellerAvatarUrl: joined?.avatar_url ?? null,
    category: row.category as Exclude<ListingCategory, 'all'>,
    listingType: normalizeListingType(row.listing_type),
    priceInr: Number(row.price_inr),
    condition: row.condition as ListingCondition,
    meetupSpot: row.meetup_spot,
    imageUrl: imageUrls[0] ?? null,
    imageUrls,
    status: row.status as ListingStatus,
    moderationStatus: row.moderation_status === 'removed' ? 'removed' : 'active',
    removedReason: row.removed_reason ?? null,
    createdAt: row.created_at,
  }
}

const LISTING_SELECT_FULL =
  'id, seller_id, college_id, title, description, category, listing_type, price_inr, condition, meetup_spot, image_url, image_urls, status, moderation_status, removed_reason, created_at, profiles!seller_id(full_name, department, semester, avatar_url)'

const LISTING_SELECT_BASE =
  'id, seller_id, college_id, title, description, category, price_inr, condition, meetup_spot, image_url, status, created_at, profiles!seller_id(full_name, department, semester)'

function isMissingColumnError(message: string): boolean {
  const lower = message.toLowerCase()
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find') ||
    lower.includes('schema cache')
  )
}

export type ListingSortOption = 'newest' | 'price-asc' | 'price-desc'

export interface DiscoverFilters {
  category: ListingCategory
  searchQuery: string
  minPriceInr: number | null
  maxPriceInr: number | null
  condition: ListingCondition | null
  listingType: ListingType | null
  sortBy: ListingSortOption
}

export interface DiscoverQueryResult {
  data: Listing[]
  totalCount: number
  hasMore: boolean
  error: string | null
}

export const DISCOVER_PAGE_SIZE = 12

function sanitizeSearchTerm(raw: string): string {
  return raw
    .replace(/[(),]/g, ' ')
    .replace(/[%_]/g, (ch) => `\\${ch}`)
    .replace(/\s+/g, ' ')
    .trim()
}

export async function queryCampusListings(
  collegeId: CampusId,
  filters: DiscoverFilters,
  offset = 0,
  limit = DISCOVER_PAGE_SIZE,
): Promise<DiscoverQueryResult> {
  if (!supabase) {
    return { data: [], totalCount: 0, hasMore: false, error: SUPABASE_CONFIG_ERROR }
  }

  const runQuery = async (selectCols: string, includeListingType: boolean) => {
    let q = supabase!
      .from('listings')
      .select(selectCols, { count: 'exact' })
      .eq('college_id', collegeId)
      .eq('status', 'active')

    if (filters.category !== 'all') {
      q = q.eq('category', filters.category)
    }

    const term = sanitizeSearchTerm(filters.searchQuery)
    if (term.length > 0) {
      q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%`)
    }

    if (filters.minPriceInr !== null && Number.isFinite(filters.minPriceInr)) {
      q = q.gte('price_inr', filters.minPriceInr)
    }

    if (filters.maxPriceInr !== null && Number.isFinite(filters.maxPriceInr)) {
      q = q.lte('price_inr', filters.maxPriceInr)
    }

    if (filters.condition) {
      q = q.eq('condition', filters.condition)
    }

    if (includeListingType && filters.listingType) {
      q = q.eq('listing_type', filters.listingType)
    }

    if (filters.sortBy === 'price-asc') {
      q = q
        .order('price_inr', { ascending: true })
        .order('created_at', { ascending: false })
    } else if (filters.sortBy === 'price-desc') {
      q = q
        .order('price_inr', { ascending: false })
        .order('created_at', { ascending: false })
    } else {
      q = q.order('created_at', { ascending: false })
    }

    return q.range(offset, offset + limit - 1)
  }

  let { data, count, error } = await runQuery(LISTING_SELECT_FULL, true)

  if (error && isMissingColumnError(error.message)) {
    const fallback = await runQuery(LISTING_SELECT_BASE, false)
    data = fallback.data as typeof data
    count = fallback.count
    error = fallback.error
  }

  if (error) {
    return { data: [], totalCount: 0, hasMore: false, error: error.message }
  }

  const mapped = ((data ?? []) as unknown as RawListingRow[]).map(mapListingRow)
  const totalCount = typeof count === 'number' ? count : offset + mapped.length
  const hasMore =
    typeof count === 'number'
      ? offset + mapped.length < count
      : mapped.length === limit

  return {
    data: mapped,
    totalCount,
    hasMore,
    error: null,
  }
}

export async function fetchCampusListings(
  collegeId: CampusId,
): Promise<{ data: Listing[]; error: string | null }> {
  if (!supabase) return { data: [], error: SUPABASE_CONFIG_ERROR }

  let { data, error } = await supabase
    .from('listings')
    .select(LISTING_SELECT_FULL)
    .eq('college_id', collegeId)
    .in('status', ['active', 'reserved'])
    .order('created_at', { ascending: false })

  if (error && isMissingColumnError(error.message)) {
    const fallback = await supabase
      .from('listings')
      .select(LISTING_SELECT_BASE)
      .eq('college_id', collegeId)
      .in('status', ['active', 'reserved'])
      .order('created_at', { ascending: false })
    data = fallback.data as typeof data
    error = fallback.error
  }

  if (error) {
    return { data: [], error: error.message }
  }

  return {
    data: ((data ?? []) as unknown as RawListingRow[]).map(mapListingRow),
    error: null,
  }
}

export async function fetchMyListings(
  userId: string,
): Promise<{ data: Listing[]; error: string | null }> {
  if (!supabase) return { data: [], error: SUPABASE_CONFIG_ERROR }

  let { data, error } = await supabase
    .from('listings')
    .select(LISTING_SELECT_FULL)
    .eq('seller_id', userId)
    .order('created_at', { ascending: false })

  if (error && isMissingColumnError(error.message)) {
    const fallback = await supabase
      .from('listings')
      .select(LISTING_SELECT_BASE)
      .eq('seller_id', userId)
      .order('created_at', { ascending: false })
    data = fallback.data as typeof data
    error = fallback.error
  }

  if (error) {
    return { data: [], error: error.message }
  }

  return {
    data: ((data ?? []) as unknown as RawListingRow[]).map(mapListingRow),
    error: null,
  }
}

export async function fetchFavoriteListings(
  userId: string,
): Promise<{ ids: string[]; listings: Listing[]; error: string | null }> {
  if (!supabase) return { ids: [], listings: [], error: SUPABASE_CONFIG_ERROR }

  let { data, error } = await supabase
    .from('favorites')
    .select(`listing_id, listings:listing_id(${LISTING_SELECT_FULL})`)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error && isMissingColumnError(error.message)) {
    const fallback = await supabase
      .from('favorites')
      .select(`listing_id, listings:listing_id(${LISTING_SELECT_BASE})`)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    data = fallback.data as typeof data
    error = fallback.error
  }

  if (error) {
    return { ids: [], listings: [], error: error.message }
  }

  const rows = (data ?? []) as unknown as {
    listing_id: string
    listings: RawListingRow | RawListingRow[] | null
  }[]

  const ids: string[] = []
  const listings: Listing[] = []

  for (const row of rows) {
    ids.push(row.listing_id)
    const item = Array.isArray(row.listings) ? row.listings[0] : row.listings
    if (item && (item.status === 'active' || item.status === 'reserved')) {
      listings.push(mapListingRow(item))
    }
  }

  return { ids, listings, error: null }
}

export async function toggleFavoriteListing(
  userId: string,
  listingId: string,
  isCurrentlySaved: boolean,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: SUPABASE_CONFIG_ERROR }

  if (isCurrentlySaved) {
    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('user_id', userId)
      .eq('listing_id', listingId)
    return { error: error ? error.message : null }
  }

  const { error } = await supabase.from('favorites').insert({
    user_id: userId,
    listing_id: listingId,
  })
  return { error: error ? error.message : null }
}

export interface CreateListingInput {
  sellerId: string
  collegeId: CampusId
  title: string
  description: string
  category: Exclude<ListingCategory, 'all'>
  listingType: ListingType
  priceInr: number
  condition: ListingCondition
  meetupSpot: string
  imageUrls?: string[]
}

export async function createListing(
  input: CreateListingInput,
): Promise<{ data: Listing | null; error: string | null }> {
  if (!supabase) return { data: null, error: SUPABASE_CONFIG_ERROR }

  // Client-side cooldown guard (best-effort UX guard; server RLS is the real protection)
  if (!Cooldown.guard(`listing-${input.sellerId}`, 3000)) {
    return { data: null, error: 'Please wait a moment before creating another listing.' }
  }

  const cleanUrls = (input.imageUrls ?? [])
    .map((u) => u.trim())
    .filter((u) => u.length > 0)

  const basePayload = {
    seller_id: input.sellerId,
    college_id: input.collegeId,
    title: input.title.trim(),
    description: input.description.trim() || null,
    category: input.category,
    price_inr: input.listingType === 'free' ? 0 : input.priceInr,
    condition: input.condition,
    meetup_spot: input.meetupSpot.trim(),
    image_url: cleanUrls[0] ?? null,
    status: 'active',
  }

  let { data, error } = await supabase
    .from('listings')
    .insert({
      ...basePayload,
      listing_type: input.listingType,
      image_urls: cleanUrls,
    })
    .select(LISTING_SELECT_FULL)
    .single()

  if (error && isMissingColumnError(error.message)) {
    const fallback = await supabase
      .from('listings')
      .insert(basePayload)
      .select(LISTING_SELECT_BASE)
      .single()
    data = fallback.data as typeof data
    error = fallback.error
  }

  if (error || !data) {
    return { data: null, error: error?.message ?? 'Could not publish listing.' }
  }

  return {
    data: mapListingRow(data as unknown as RawListingRow),
    error: null,
  }
}

export interface UpdateListingInput {
  title: string
  description: string
  category: Exclude<ListingCategory, 'all'>
  listingType: ListingType
  priceInr: number
  condition: ListingCondition
  meetupSpot: string
  imageUrls: string[]
}

export async function updateListing(
  listingId: string,
  sellerId: string,
  input: UpdateListingInput,
): Promise<{ data: Listing | null; error: string | null }> {
  if (!supabase) return { data: null, error: SUPABASE_CONFIG_ERROR }

  // Client-side cooldown guard (best-effort UX guard; server RLS is the real protection)
  if (!Cooldown.guard(`listing-update-${sellerId}`, 3000)) {
    return { data: null, error: 'Please wait a moment before saving changes.' }
  }

  const cleanUrls = input.imageUrls
    .map((u) => u.trim())
    .filter((u) => u.length > 0)

  const basePayload = {
    title: input.title.trim(),
    description: input.description.trim() || null,
    category: input.category,
    price_inr: input.listingType === 'free' ? 0 : input.priceInr,
    condition: input.condition,
    meetup_spot: input.meetupSpot.trim(),
    image_url: cleanUrls[0] ?? null,
    updated_at: new Date().toISOString(),
  }

  let { data, error } = await supabase
    .from('listings')
    .update({
      ...basePayload,
      listing_type: input.listingType,
      image_urls: cleanUrls,
    })
    .eq('id', listingId)
    .eq('seller_id', sellerId)
    .select(LISTING_SELECT_FULL)
    .single()

  if (error && isMissingColumnError(error.message)) {
    const fallback = await supabase
      .from('listings')
      .update(basePayload)
      .eq('id', listingId)
      .eq('seller_id', sellerId)
      .select(LISTING_SELECT_BASE)
      .single()
    data = fallback.data as typeof data
    error = fallback.error
  }

  if (error || !data) {
    return { data: null, error: error?.message ?? 'Could not update listing.' }
  }

  return {
    data: mapListingRow(data as unknown as RawListingRow),
    error: null,
  }
}

export async function updateListingStatus(
  listingId: string,
  sellerId: string,
  status: ListingStatus,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: SUPABASE_CONFIG_ERROR }

  const { error } = await supabase
    .from('listings')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', listingId)
    .eq('seller_id', sellerId)

  return { error: error ? error.message : null }
}

export async function deleteListing(
  listingId: string,
  sellerId: string,
  imageUrls: string[] = [],
): Promise<{ error: string | null }> {
  if (!supabase) return { error: SUPABASE_CONFIG_ERROR }

  const { error } = await supabase
    .from('listings')
    .delete()
    .eq('id', listingId)
    .eq('seller_id', sellerId)

  if (error) {
    return { error: error.message }
  }

  if (imageUrls.length > 0) {
    await deleteStorageFilesByPublicUrls(LISTING_IMAGES_BUCKET, imageUrls)
  }

  return { error: null }
}
