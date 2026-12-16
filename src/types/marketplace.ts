export type CampusId = 'jssateb' | 'rvce' | 'bmsce' | 'pesu'

export interface Campus {
  id: CampusId
  shortName: string
  name: string
  city: string
  domain: string
  active: boolean
}

export type ListingCategory = 'all' | 'books' | 'tech' | 'dorm' | 'gear'

export type ListingCondition = 'Like New' | 'Good' | 'Fair'

export type ListingType = 'sell' | 'exchange' | 'free'

export type ListingStatus = 'active' | 'reserved' | 'sold' | 'archived'

export type ModerationStatus = 'active' | 'removed'

export type ReportReason =
  | 'spam'
  | 'fake_or_scam'
  | 'wrong_category'
  | 'prohibited_item'
  | 'inappropriate'
  | 'other'

export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed'

export interface Listing {
  id: string
  sellerId: string
  campusId: CampusId
  title: string
  description: string | null
  sellerName: string
  sellerDept: string | null
  sellerSemester: number | null
  sellerAvatarUrl: string | null
  category: Exclude<ListingCategory, 'all'>
  listingType: ListingType
  priceInr: number
  condition: ListingCondition
  meetupSpot: string
  imageUrl: string | null
  imageUrls: string[]
  status: ListingStatus
  moderationStatus?: ModerationStatus
  removedReason?: string | null
  createdAt: string
}

export type NavTab = 'discover' | 'saved' | 'my-listings' | 'chats' | 'profile' | 'sell'

export interface ChatParticipant {
  id: string
  fullName: string
  department: string | null
  semester: number | null
  avatarUrl: string | null
}

export interface ChatListingSummary {
  id: string
  title: string
  priceInr: number
  listingType: ListingType
  status: ListingStatus
  moderationStatus?: ModerationStatus
  removedReason?: string | null
  meetupSpot: string
  imageUrl: string | null
  category: Exclude<ListingCategory, 'all'>
}

export interface ChatThread {
  id: string
  listingId: string
  buyerId: string
  sellerId: string
  createdAt: string
  updatedAt: string
  lastMessage: string | null
  lastMessageAt: string | null
  otherUser: ChatParticipant
  listing: ChatListingSummary | null
  unreadCount: number
}

export interface ChatMessage {
  id: string
  chatId: string
  senderId: string
  content: string
  createdAt: string
  readAt: string | null
  localStatus?: 'sending' | 'failed'
  localError?: string | null
}

export interface BlockedUserRecord {
  id: string
  blockedId: string
  fullName: string
  department: string | null
  semester: number | null
  avatarUrl: string | null
  createdAt: string
}

export interface ListingReport {
  id: string
  reporterId: string
  listingId: string
  reason: ReportReason
  details: string | null
  status: ReportStatus
  reviewedBy: string | null
  reviewedAt: string | null
  createdAt: string
  reporterName: string
  reporterEmail: string
  listing: {
    id: string
    title: string
    priceInr: number
    listingType: ListingType
    category: Exclude<ListingCategory, 'all'>
    imageUrl: string | null
    status: ListingStatus
    moderationStatus: ModerationStatus
    removedReason: string | null
    sellerId: string
    sellerName: string
    sellerDept: string | null
  } | null
}

export interface AdminDashboardCounts {
  openReports: number
  removedListings: number
}
