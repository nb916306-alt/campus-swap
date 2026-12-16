import { CAMPUSES } from '@/data/campuses'
import { supabase } from '@/lib/supabase'
import type { Campus, CampusId } from '@/types/marketplace'

interface RawCollegeRow {
  id: string
  short_name: string
  name: string
  city: string
  domain: string
  active: boolean
}

/**
 * Fetch available colleges from `public.colleges` (expandable multi-college list),
 * falling back to local CAMPUSES metadata if unreachable or unconfigured.
 */
export async function fetchColleges(): Promise<Campus[]> {
  if (!supabase) return CAMPUSES

  const { data, error } = await supabase
    .from('colleges')
    .select('id, short_name, name, city, domain, active')
    .order('active', { ascending: false })
    .order('short_name', { ascending: true })

  if (error || !data || data.length === 0) {
    return CAMPUSES
  }

  return (data as RawCollegeRow[]).map((row) => ({
    id: row.id as CampusId,
    shortName: row.active ? row.short_name : `${row.short_name} (Soon)`,
    name: row.name,
    city: row.city,
    domain: row.domain,
    active: Boolean(row.active),
  }))
}
