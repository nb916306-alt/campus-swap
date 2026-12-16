import { supabase, SUPABASE_CONFIG_ERROR } from '@/lib/supabase'

export interface AppNotification {
  id: string
  type: string
  title: string
  body: string
  link: string | null
  readAt: string | null
  createdAt: string
}

interface NotificationRow {
  id: string
  type: string
  title: string
  body: string
  link: string | null
  read_at: string | null
  created_at: string
}

function mapRow(row: NotificationRow): AppNotification {
  return { id: row.id, type: row.type, title: row.title, body: row.body, link: row.link, readAt: row.read_at, createdAt: row.created_at }
}

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export async function fetchNotifications(): Promise<{ data: AppNotification[]; error: string | null }> {
  if (!supabase) return { data: [], error: SUPABASE_CONFIG_ERROR }
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('id,type,title,body,link,read_at,created_at')
      .order('created_at', { ascending: false })
      .limit(100)
    return { data: ((data ?? []) as NotificationRow[]).map(mapRow), error: error?.message ?? null }
  } catch (error) {
    return { data: [], error: messageFrom(error, 'Could not load notifications.') }
  }
}

export async function markNotificationRead(id: string): Promise<string | null> {
  if (!supabase) return SUPABASE_CONFIG_ERROR
  try {
    const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id)
    return error?.message ?? null
  } catch (error) {
    return messageFrom(error, 'Could not update the notification.')
  }
}

export async function markAllNotificationsRead(): Promise<string | null> {
  if (!supabase) return SUPABASE_CONFIG_ERROR
  try {
    const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)
    return error?.message ?? null
  } catch (error) {
    return messageFrom(error, 'Could not update notifications.')
  }
}

/** Safe to call even when Realtime is unavailable; always returns an unsubscribe function. */
export function subscribeToNotifications(onChange: () => void): () => void {
  if (!supabase) return () => undefined
  try {
    // A unique topic lets the screen and the header counter subscribe independently.
    const topic = `user-notifications-${Math.random().toString(36).slice(2)}`
    const channel = supabase
      .channel(topic)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => {
        try {
          onChange()
        } catch {
          /* a failed refresh must never break the subscription itself */
        }
      })
      .subscribe()
    return () => {
      try {
        void supabase?.removeChannel(channel)
      } catch {
        /* leaving the screen must never throw */
      }
    }
  } catch {
    return () => undefined
  }
}
