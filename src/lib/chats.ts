import { supabase, SUPABASE_CONFIG_ERROR } from '@/lib/supabase'
import { Cooldown } from '@/lib/cooldown'
import type {
  ChatListingSummary,
  ChatMessage,
  ChatParticipant,
  ChatThread,
  ListingCategory,
  ListingStatus,
  ListingType,
} from '@/types/marketplace'

export const CHAT_PAGE_SIZE = 30
export const MAX_CHAT_MESSAGE_LENGTH = 1000

interface RawProfileRow {
  id?: string
  full_name: string | null
  department: string | null
  semester: number | null
  avatar_url?: string | null
}

interface RawListingSummaryRow {
  id: string
  title: string
  price_inr: number
  listing_type?: string | null
  status: string
  moderation_status?: string | null
  removed_reason?: string | null
  meetup_spot: string
  image_url: string | null
  image_urls?: string[] | null
  category: string
}

interface RawChatRow {
  id: string
  listing_id: string
  buyer_id: string
  seller_id: string
  created_at: string
  updated_at: string
  last_message: string | null
  last_message_at: string | null
  buyer: RawProfileRow | RawProfileRow[] | null
  seller: RawProfileRow | RawProfileRow[] | null
  listing: RawListingSummaryRow | RawListingSummaryRow[] | null
}

export interface RawMessageRow {
  id: string
  chat_id: string
  sender_id: string
  content: string
  created_at: string
  read_at: string | null
}

const CHAT_SELECT_FULL = `
  id,
  listing_id,
  buyer_id,
  seller_id,
  created_at,
  updated_at,
  last_message,
  last_message_at,
  buyer:profiles!buyer_id(id, full_name, department, semester, avatar_url),
  seller:profiles!seller_id(id, full_name, department, semester, avatar_url),
  listing:listings!listing_id(id, title, price_inr, listing_type, status, moderation_status, removed_reason, meetup_spot, image_url, image_urls, category)
`

const CHAT_SELECT_BASE = `
  id,
  listing_id,
  buyer_id,
  seller_id,
  created_at,
  updated_at,
  last_message,
  last_message_at,
  buyer:profiles!buyer_id(id, full_name, department, semester),
  seller:profiles!seller_id(id, full_name, department, semester),
  listing:listings!listing_id(id, title, price_inr, status, meetup_spot, image_url, category)
`

function isMissingColumnError(message: string): boolean {
  const lower = message.toLowerCase()
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find') ||
    lower.includes('schema cache')
  )
}

function normalizeRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

function mapParticipant(
  raw: RawProfileRow | null,
  fallbackId: string,
): ChatParticipant {
  return {
    id: raw?.id ?? fallbackId,
    fullName: raw?.full_name?.trim() || 'Campus Student',
    department: raw?.department ?? null,
    semester: raw?.semester != null ? Number(raw.semester) : null,
    avatarUrl: raw?.avatar_url ?? null,
  }
}

function mapListingSummary(
  raw: RawListingSummaryRow | null,
): ChatListingSummary | null {
  if (!raw) return null
  const firstFromArr = Array.isArray(raw.image_urls)
    ? raw.image_urls.find((u): u is string => typeof u === 'string' && u.trim().length > 0)
    : undefined
  const imageUrl = firstFromArr?.trim() || raw.image_url?.trim() || null
  const listingType: ListingType =
    raw.listing_type === 'exchange' || raw.listing_type === 'free'
      ? raw.listing_type
      : 'sell'

  return {
    id: raw.id,
    title: raw.title,
    priceInr: Number(raw.price_inr),
    listingType,
    status: raw.status as ListingStatus,
    moderationStatus: raw.moderation_status === 'removed' ? 'removed' : 'active',
    removedReason: raw.removed_reason ?? null,
    meetupSpot: raw.meetup_spot,
    imageUrl,
    category: raw.category as Exclude<ListingCategory, 'all'>,
  }
}

function mapChatRow(
  row: RawChatRow,
  currentUserId: string,
  unreadCount = 0,
): ChatThread {
  const isBuyer = row.buyer_id === currentUserId
  const otherId = isBuyer ? row.seller_id : row.buyer_id
  const otherRaw = normalizeRelation(isBuyer ? row.seller : row.buyer)
  const listingRaw = normalizeRelation(row.listing)

  return {
    id: row.id,
    listingId: row.listing_id,
    buyerId: row.buyer_id,
    sellerId: row.seller_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastMessage: row.last_message ?? null,
    lastMessageAt: row.last_message_at ?? null,
    otherUser: mapParticipant(otherRaw, otherId),
    listing: mapListingSummary(listingRaw),
    unreadCount,
  }
}

export function mapMessageRow(row: RawMessageRow): ChatMessage {
  return {
    id: row.id,
    chatId: row.chat_id,
    senderId: row.sender_id,
    content: row.content,
    createdAt: row.created_at,
    readAt: row.read_at ?? null,
  }
}

function sortThreadsLatest(threads: ChatThread[]): ChatThread[] {
  return [...threads].sort((a, b) => {
    const aTime = Date.parse(a.lastMessageAt ?? a.updatedAt ?? a.createdAt) || 0
    const bTime = Date.parse(b.lastMessageAt ?? b.updatedAt ?? b.createdAt) || 0
    return bTime - aTime
  })
}

export async function findOrCreateChat(
  listingId: string,
  buyerId: string,
  sellerId: string,
): Promise<{ data: ChatThread | null; error: string | null }> {
  if (!supabase) return { data: null, error: SUPABASE_CONFIG_ERROR }

  if (buyerId === sellerId) {
    return { data: null, error: 'You cannot message yourself on your own listing.' }
  }

  const selectExisting = async (selectCols: string) =>
    supabase!
      .from('chats')
      .select(selectCols)
      .eq('listing_id', listingId)
      .eq('buyer_id', buyerId)
      .maybeSingle()

  let existing = await selectExisting(CHAT_SELECT_FULL)
  if (existing.error && isMissingColumnError(existing.error.message)) {
    existing = (await selectExisting(CHAT_SELECT_BASE)) as typeof existing
  }

  if (existing.error) {
    return { data: null, error: existing.error.message }
  }

  if (existing.data) {
    return {
      data: mapChatRow(existing.data as unknown as RawChatRow, buyerId, 0),
      error: null,
    }
  }

  const insertChat = async (selectCols: string) =>
    supabase!
      .from('chats')
      .insert({
        listing_id: listingId,
        buyer_id: buyerId,
        seller_id: sellerId,
      })
      .select(selectCols)
      .single()

  let created = await insertChat(CHAT_SELECT_FULL)
  if (created.error && isMissingColumnError(created.error.message)) {
    created = (await insertChat(CHAT_SELECT_BASE)) as typeof created
  }

  // Handle race condition if chat was created concurrently
  if (created.error && created.error.code === '23505') {
    let retryExisting = await selectExisting(CHAT_SELECT_FULL)
    if (retryExisting.error && isMissingColumnError(retryExisting.error.message)) {
      retryExisting = (await selectExisting(CHAT_SELECT_BASE)) as typeof retryExisting
    }
    if (retryExisting.data) {
      return {
        data: mapChatRow(retryExisting.data as unknown as RawChatRow, buyerId, 0),
        error: null,
      }
    }
  }

  if (created.error || !created.data) {
    const msg = created.error?.message ?? 'Could not open conversation.'
    const isBlockedRls =
      created.error?.code === '42501' || msg.toLowerCase().includes('row-level security')
    return {
      data: null,
      error: isBlockedRls
        ? 'You cannot message this user because one of you has blocked the other.'
        : msg,
    }
  }

  return {
    data: mapChatRow(created.data as unknown as RawChatRow, buyerId, 0),
    error: null,
  }
}

export async function fetchUserChats(
  userId: string,
): Promise<{ data: ChatThread[]; totalUnread: number; error: string | null }> {
  if (!supabase) return { data: [], totalUnread: 0, error: SUPABASE_CONFIG_ERROR }

  const runChatsQuery = async (selectCols: string) =>
    supabase!
      .from('chats')
      .select(selectCols)
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .order('updated_at', { ascending: false })

  let chatsRes = await runChatsQuery(CHAT_SELECT_FULL)
  if (chatsRes.error && isMissingColumnError(chatsRes.error.message)) {
    chatsRes = (await runChatsQuery(CHAT_SELECT_BASE)) as typeof chatsRes
  }

  if (chatsRes.error) {
    return { data: [], totalUnread: 0, error: chatsRes.error.message }
  }

  const unreadRes = await supabase
    .from('messages')
    .select('chat_id')
    .neq('sender_id', userId)
    .is('read_at', null)

  const unreadMap = new Map<string, number>()
  let totalUnread = 0

  if (!unreadRes.error && Array.isArray(unreadRes.data)) {
    for (const row of unreadRes.data as { chat_id: string }[]) {
      unreadMap.set(row.chat_id, (unreadMap.get(row.chat_id) ?? 0) + 1)
      totalUnread += 1
    }
  }

  const rows = (chatsRes.data ?? []) as unknown as RawChatRow[]
  const threads = sortThreadsLatest(
    rows.map((row) => mapChatRow(row, userId, unreadMap.get(row.id) ?? 0)),
  )

  return { data: threads, totalUnread, error: null }
}

export async function fetchTotalUnreadCount(
  userId: string,
): Promise<{ count: number; error: string | null }> {
  if (!supabase) return { count: 0, error: SUPABASE_CONFIG_ERROR }

  const { count, error } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .neq('sender_id', userId)
    .is('read_at', null)

  if (error) {
    return { count: 0, error: error.message }
  }

  return { count: count ?? 0, error: null }
}

export async function fetchChatMessages(
  chatId: string,
  before?: { createdAt: string; id: string },
  limit = CHAT_PAGE_SIZE,
): Promise<{ data: ChatMessage[]; hasMore: boolean; error: string | null }> {
  if (!supabase) return { data: [], hasMore: false, error: SUPABASE_CONFIG_ERROR }

  let query = supabase
    .from('messages')
    .select('id, chat_id, sender_id, content, created_at, read_at')
    .eq('chat_id', chatId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1)

  if (before) {
    query = query.or(
      `created_at.lt.${before.createdAt},and(created_at.eq.${before.createdAt},id.lt.${before.id})`,
    )
  }

  const { data, error } = await query

  if (error) {
    return { data: [], hasMore: false, error: error.message }
  }

  const rows = (data ?? []) as unknown as RawMessageRow[]
  const hasMore = rows.length > limit
  const pageRows = hasMore ? rows.slice(0, limit) : rows
  const chronological = [...pageRows].reverse().map(mapMessageRow)

  return {
    data: chronological,
    hasMore,
    error: null,
  }
}

export async function sendChatMessage(
  chatId: string,
  senderId: string,
  rawContent: string,
): Promise<{ data: ChatMessage | null; error: string | null }> {
  if (!supabase) return { data: null, error: SUPABASE_CONFIG_ERROR }

  // Client-side cooldown guard (best-effort UX guard; server RLS is the real protection)
  if (!Cooldown.guard(`msg-${chatId}-${senderId}`, 1500)) {
    return { data: null, error: 'Please wait a moment before sending another message.' }
  }

  const content = rawContent.trim()
  if (content.length === 0) {
    return { data: null, error: 'Message cannot be empty.' }
  }
  if (content.length > MAX_CHAT_MESSAGE_LENGTH) {
    return {
      data: null,
      error: `Message must be ${MAX_CHAT_MESSAGE_LENGTH} characters or fewer.`,
    }
  }

  const { data, error } = await supabase
    .from('messages')
    .insert({
      chat_id: chatId,
      sender_id: senderId,
      content,
    })
    .select('id, chat_id, sender_id, content, created_at, read_at')
    .single()

  if (error || !data) {
    const msg = error?.message ?? 'Could not send message.'
    const isBlockedRls =
      error?.code === '42501' || msg.toLowerCase().includes('row-level security')
    return {
      data: null,
      error: isBlockedRls
        ? 'Message could not be sent because one of you blocked the other.'
        : msg,
    }
  }

  return {
    data: mapMessageRow(data as unknown as RawMessageRow),
    error: null,
  }
}

export async function markChatMessagesAsRead(
  chatId: string,
  currentUserId: string,
): Promise<{ updatedIds: string[]; error: string | null }> {
  if (!supabase) return { updatedIds: [], error: SUPABASE_CONFIG_ERROR }

  const readAt = new Date().toISOString()
  const { data, error } = await supabase
    .from('messages')
    .update({ read_at: readAt })
    .eq('chat_id', chatId)
    .neq('sender_id', currentUserId)
    .is('read_at', null)
    .select('id')

  if (error) {
    return { updatedIds: [], error: error.message }
  }

  const updatedIds = Array.isArray(data)
    ? (data as { id: string }[]).map((row) => row.id)
    : []

  return { updatedIds, error: null }
}

export function subscribeToChatMessages(
  chatId: string,
  callbacks: {
    onInsert: (message: ChatMessage) => void
    onUpdate?: (message: ChatMessage) => void
  },
): () => void {
  if (!supabase) return () => {}

  const client = supabase
  const channel = client
    .channel(`chat-messages:${chatId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `chat_id=eq.${chatId}`,
      },
      (payload) => {
        if (payload.new) {
          callbacks.onInsert(mapMessageRow(payload.new as RawMessageRow))
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
        filter: `chat_id=eq.${chatId}`,
      },
      (payload) => {
        if (payload.new && callbacks.onUpdate) {
          callbacks.onUpdate(mapMessageRow(payload.new as RawMessageRow))
        }
      },
    )
    .subscribe()

  return () => {
    void client.removeChannel(channel)
  }
}

export function subscribeToUserMessageEvents(
  userId: string,
  onChange: () => void,
): () => void {
  if (!supabase) return () => {}

  const client = supabase
  const channel = client
    .channel(`user-messages:${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
      },
      () => {
        onChange()
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
      },
      () => {
        onChange()
      },
    )
    .subscribe()

  return () => {
    void client.removeChannel(channel)
  }
}
