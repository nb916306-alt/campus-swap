import { supabase, SUPABASE_CONFIG_ERROR } from '@/lib/supabase'
import { Cooldown } from '@/lib/cooldown'
import type {
  AdminDashboardCounts,
  BlockedUserRecord,
  ListingCategory,
  ListingReport,
  ListingStatus,
  ListingType,
  ModerationStatus,
  ReportReason,
  ReportStatus,
} from '@/types/marketplace'

export const MAX_REPORT_DETAILS_LENGTH = 500
export const MAX_REMOVAL_REASON_LENGTH = 300

export const REPORT_REASON_OPTIONS: {
  value: ReportReason
  label: string
  description: string
}[] = [
  { value: 'spam', label: 'Spam', description: 'Repeated, misleading, or promotional posts' },
  { value: 'fake_or_scam', label: 'Fake or scam', description: 'Suspicious pricing, fake item, or scam behavior' },
  { value: 'wrong_category', label: 'Wrong category', description: 'Listed in the wrong campus category' },
  { value: 'prohibited_item', label: 'Prohibited item', description: 'Not allowed on campus marketplace' },
  { value: 'inappropriate', label: 'Inappropriate', description: 'Offensive text, photos, or harassment' },
  { value: 'other', label: 'Other', description: 'Another issue for campus moderators' },
]

export function getReportReasonLabel(reason: ReportReason): string {
  return REPORT_REASON_OPTIONS.find((opt) => opt.value === reason)?.label ?? 'Other'
}

function normalizeRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

export async function checkUserAlreadyReported(
  listingId: string,
  reporterId: string,
): Promise<{ reported: boolean; error: string | null }> {
  if (!supabase) return { reported: false, error: SUPABASE_CONFIG_ERROR }

  const { data, error } = await supabase
    .from('reports')
    .select('id')
    .eq('listing_id', listingId)
    .eq('reporter_id', reporterId)
    .maybeSingle()

  if (error) {
    return { reported: false, error: error.message }
  }

  return { reported: Boolean(data), error: null }
}

export async function submitListingReport(input: {
  listingId: string
  reporterId: string
  reason: ReportReason
  details?: string
}): Promise<{ error: string | null; alreadyReported?: boolean }> {
  if (!supabase) return { error: SUPABASE_CONFIG_ERROR }

  // Client-side cooldown guard (best-effort UX guard; server RLS / DB constraints are the real protection)
  if (!Cooldown.guard(`report-${input.reporterId}`, 3000)) {
    return { error: 'Please wait a moment before submitting another report.' }
  }

  const trimmedDetails = input.details?.trim() ?? ''
  if (trimmedDetails.length > MAX_REPORT_DETAILS_LENGTH) {
    return {
      error: `Details must be ${MAX_REPORT_DETAILS_LENGTH} characters or fewer.`,
    }
  }

  const { error } = await supabase.from('reports').insert({
    listing_id: input.listingId,
    reporter_id: input.reporterId,
    reason: input.reason,
    details: trimmedDetails.length > 0 ? trimmedDetails : null,
  })

  if (error) {
    if (error.code === '23505') {
      return {
        error: 'You already reported this listing.',
        alreadyReported: true,
      }
    }
    return { error: error.message }
  }

  return { error: null }
}

interface RawBlockedRow {
  id: string
  blocked_id: string
  created_at: string
  blocked:
    | {
        full_name: string | null
        department: string | null
        semester: number | null
        avatar_url: string | null
      }
    | {
        full_name: string | null
        department: string | null
        semester: number | null
        avatar_url: string | null
      }[]
    | null
}

export async function fetchBlockedUsers(
  userId: string,
): Promise<{ data: BlockedUserRecord[]; error: string | null }> {
  if (!supabase) return { data: [], error: SUPABASE_CONFIG_ERROR }

  const { data, error } = await supabase
    .from('blocks')
    .select(
      'id, blocked_id, created_at, blocked:profiles!blocked_id(full_name, department, semester, avatar_url)',
    )
    .eq('blocker_id', userId)
    .order('created_at', { ascending: false })

  if (error) {
    return { data: [], error: error.message }
  }

  const rows = (data ?? []) as unknown as RawBlockedRow[]
  const mapped: BlockedUserRecord[] = rows.map((row) => {
    const profile = normalizeRelation(row.blocked)
    return {
      id: row.id,
      blockedId: row.blocked_id,
      fullName: profile?.full_name?.trim() || 'Campus Student',
      department: profile?.department ?? null,
      semester: profile?.semester != null ? Number(profile.semester) : null,
      avatarUrl: profile?.avatar_url ?? null,
      createdAt: row.created_at,
    }
  })

  return { data: mapped, error: null }
}

export async function getPairBlockStatus(
  otherUserId: string,
): Promise<{ iBlocked: boolean; blockedMe: boolean; error: string | null }> {
  if (!supabase) {
    return { iBlocked: false, blockedMe: false, error: SUPABASE_CONFIG_ERROR }
  }

  const { data, error } = await supabase.rpc('get_pair_block_status', {
    other_user_id: otherUserId,
  })

  if (!error) {
    const row = Array.isArray(data)
      ? (data[0] as { i_blocked?: boolean; blocked_me?: boolean } | undefined)
      : (data as { i_blocked?: boolean; blocked_me?: boolean } | null)
    return {
      iBlocked: Boolean(row?.i_blocked),
      blockedMe: Boolean(row?.blocked_me),
      error: null,
    }
  }

  // Fallback if phase5a.sql RPC has not been installed yet
  const lower = error.message.toLowerCase()
  if (lower.includes('could not find') || lower.includes('does not exist')) {
    const { data: userData } = await supabase.auth.getUser()
    const uid = userData.user?.id
    if (!uid) return { iBlocked: false, blockedMe: false, error: null }
    const direct = await supabase
      .from('blocks')
      .select('id')
      .eq('blocker_id', uid)
      .eq('blocked_id', otherUserId)
      .maybeSingle()
    return {
      iBlocked: Boolean(direct.data),
      blockedMe: false,
      error: null,
    }
  }

  return { iBlocked: false, blockedMe: false, error: error.message }
}

export async function blockUser(
  blockerId: string,
  blockedId: string,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
  if (blockerId === blockedId) {
    return { error: 'You cannot block yourself.' }
  }

  const { error } = await supabase.from('blocks').insert({
    blocker_id: blockerId,
    blocked_id: blockedId,
  })

  if (error && error.code !== '23505') {
    return { error: error.message }
  }

  return { error: null }
}

export async function unblockUser(
  blockerId: string,
  blockedId: string,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: SUPABASE_CONFIG_ERROR }

  const { error } = await supabase
    .from('blocks')
    .delete()
    .eq('blocker_id', blockerId)
    .eq('blocked_id', blockedId)

  return { error: error ? error.message : null }
}

export async function checkIsAdmin(): Promise<{ isAdmin: boolean; error: string | null }> {
  if (!supabase) return { isAdmin: false, error: SUPABASE_CONFIG_ERROR }

  const { data, error } = await supabase.rpc('is_admin')
  if (error) {
    return { isAdmin: false, error: error.message }
  }
  return { isAdmin: Boolean(data), error: null }
}

interface RawAdminReportRow {
  id: string
  reporter_id: string
  listing_id: string
  reason: string
  details: string | null
  status: string
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  reporter:
    | { full_name: string | null; email: string | null }
    | { full_name: string | null; email: string | null }[]
    | null
  listing:
    | {
        id: string
        title: string
        price_inr: number
        listing_type: string | null
        category: string
        image_url: string | null
        image_urls: string[] | null
        status: string
        moderation_status: string | null
        removed_reason: string | null
        seller_id: string
        seller:
          | { full_name: string | null; department: string | null }
          | { full_name: string | null; department: string | null }[]
          | null
      }
    | {
        id: string
        title: string
        price_inr: number
        listing_type: string | null
        category: string
        image_url: string | null
        image_urls: string[] | null
        status: string
        moderation_status: string | null
        removed_reason: string | null
        seller_id: string
        seller:
          | { full_name: string | null; department: string | null }
          | { full_name: string | null; department: string | null }[]
          | null
      }[]
    | null
}

function mapAdminReport(row: RawAdminReportRow): ListingReport {
  const reporter = normalizeRelation(row.reporter)
  const listing = normalizeRelation(row.listing)
  const seller = listing ? normalizeRelation(listing.seller) : null

  const firstImg =
    listing && Array.isArray(listing.image_urls)
      ? listing.image_urls.find((u) => typeof u === 'string' && u.trim().length > 0)
      : undefined
  const imageUrl = firstImg?.trim() || listing?.image_url?.trim() || null

  const listingType: ListingType =
    listing?.listing_type === 'exchange' || listing?.listing_type === 'free'
      ? listing.listing_type
      : 'sell'

  return {
    id: row.id,
    reporterId: row.reporter_id,
    listingId: row.listing_id,
    reason: row.reason as ReportReason,
    details: row.details ?? null,
    status: row.status as ReportStatus,
    reviewedBy: row.reviewed_by ?? null,
    reviewedAt: row.reviewed_at ?? null,
    createdAt: row.created_at,
    reporterName: reporter?.full_name?.trim() || 'Campus Student',
    reporterEmail: reporter?.email ?? '',
    listing: listing
      ? {
          id: listing.id,
          title: listing.title,
          priceInr: Number(listing.price_inr),
          listingType,
          category: listing.category as Exclude<ListingCategory, 'all'>,
          imageUrl,
          status: listing.status as ListingStatus,
          moderationStatus: listing.moderation_status === 'removed' ? 'removed' : 'active',
          removedReason: listing.removed_reason ?? null,
          sellerId: listing.seller_id,
          sellerName: seller?.full_name?.trim() || 'Campus Student',
          sellerDept: seller?.department ?? null,
        }
      : null,
  }
}

export async function fetchAdminDashboardData(): Promise<{
  counts: AdminDashboardCounts
  reports: ListingReport[]
  error: string | null
}> {
  if (!supabase) {
    return {
      counts: { openReports: 0, removedListings: 0 },
      reports: [],
      error: SUPABASE_CONFIG_ERROR,
    }
  }

  const [reportsRes, openCountRes, removedCountRes] = await Promise.all([
    supabase
      .from('reports')
      .select(
        `
        id,
        reporter_id,
        listing_id,
        reason,
        details,
        status,
        reviewed_by,
        reviewed_at,
        created_at,
        reporter:profiles!reporter_id(full_name, email),
        listing:listings!listing_id(
          id,
          title,
          price_inr,
          listing_type,
          category,
          image_url,
          image_urls,
          status,
          moderation_status,
          removed_reason,
          seller_id,
          seller:profiles!seller_id(full_name, department)
        )
      `,
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('reports')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open'),
    supabase
      .from('listings')
      .select('id', { count: 'exact', head: true })
      .eq('moderation_status', 'removed'),
  ])

  if (reportsRes.error) {
    return {
      counts: { openReports: 0, removedListings: 0 },
      reports: [],
      error: reportsRes.error.message,
    }
  }
  if (openCountRes.error) {
    return {
      counts: { openReports: 0, removedListings: 0 },
      reports: [],
      error: openCountRes.error.message,
    }
  }
  if (removedCountRes.error) {
    return {
      counts: { openReports: 0, removedListings: 0 },
      reports: [],
      error: removedCountRes.error.message,
    }
  }

  const reports = ((reportsRes.data ?? []) as unknown as RawAdminReportRow[]).map(
    mapAdminReport,
  )

  return {
    counts: {
      openReports: openCountRes.count ?? 0,
      removedListings: removedCountRes.count ?? 0,
    },
    reports,
    error: null,
  }
}

export async function updateReportStatus(input: {
  reportId: string
  adminUserId: string
  status: ReportStatus
}): Promise<{ reviewedAt: string | null; error: string | null }> {
  if (!supabase) return { reviewedAt: null, error: SUPABASE_CONFIG_ERROR }

  const reviewedAt = new Date().toISOString()
  const { error } = await supabase
    .from('reports')
    .update({
      status: input.status,
      reviewed_by: input.adminUserId,
      reviewed_at: reviewedAt,
    })
    .eq('id', input.reportId)

  if (error) {
    return { reviewedAt: null, error: error.message }
  }

  return { reviewedAt, error: null }
}

export async function moderateListingFromReport(input: {
  reportId: string
  listingId: string
  adminUserId: string
  moderationStatus: ModerationStatus
  removedReason?: string | null
  nextReportStatus?: ReportStatus
}): Promise<{ reviewedAt: string | null; error: string | null }> {
  if (!supabase) return { reviewedAt: null, error: SUPABASE_CONFIG_ERROR }

  const cleanReason =
    input.moderationStatus === 'removed'
      ? (input.removedReason?.trim() || 'Removed by campus moderators')
      : null

  if (cleanReason && cleanReason.length > MAX_REMOVAL_REASON_LENGTH) {
    return {
      reviewedAt: null,
      error: `Removal reason must be ${MAX_REMOVAL_REASON_LENGTH} characters or fewer.`,
    }
  }

  const nowIso = new Date().toISOString()
  const { error: listingErr } = await supabase
    .from('listings')
    .update({
      moderation_status: input.moderationStatus,
      removed_reason: cleanReason,
      updated_at: nowIso,
    })
    .eq('id', input.listingId)

  if (listingErr) {
    return { reviewedAt: null, error: listingErr.message }
  }

  const reportPayload: {
    reviewed_by: string
    reviewed_at: string
    status?: ReportStatus
  } = {
    reviewed_by: input.adminUserId,
    reviewed_at: nowIso,
  }
  if (input.nextReportStatus) {
    reportPayload.status = input.nextReportStatus
  }

  const { error: reportErr } = await supabase
    .from('reports')
    .update(reportPayload)
    .eq('id', input.reportId)

  if (reportErr) {
    return { reviewedAt: null, error: reportErr.message }
  }

  return { reviewedAt: nowIso, error: null }
}
