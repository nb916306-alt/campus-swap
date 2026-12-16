/** Friendly error message formatting for Supabase / generic errors.
 * Keeps raw messages out of UI; returns a user-friendly string.
 */
export function formatSupabaseError(error: unknown): string {
  if (!error) return 'Could not complete the operation.'
  if (typeof error === 'string') {
    const lower = error.toLowerCase()
    if (error === 'You cannot block yourself.' || error === 'You already reported this listing.') return error
    if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('security purposes')) {
      return 'Too many requests right now. Please wait a moment and try again.'
    }
    if (lower.includes('invalid login credentials') || lower.includes('email not confirmed')) {
      // These are auth errors; keep generic
    }
    if (lower.includes('policy') && lower.includes('row-level security')) {
      return 'You do not have permission to perform this action.'
    }
    if (lower.includes('foreign key') || lower.includes('reference')) {
      return 'This action cannot be completed because of a related record.'
    }
    if (lower.includes('validation') || lower.includes('check constraint')) {
      return 'The data you entered does not meet requirements. Please review and try again.'
    }
    if (lower.includes('failed to fetch') || lower.includes('network')) {
      return 'Could not connect. Check your internet connection and try again.'
    }
    return 'Could not complete the operation. Please try again.'
  }
  if (error instanceof Error) {
    return formatSupabaseError(error.message)
  }
  return 'Could not complete the operation.'
}

export function formatAuthError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase()
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your details and try again.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Please verify your email address from your inbox before logging in.'
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'An account with this email already exists. Try logging in instead.'
  }
  if (lower.includes('password should be at least')) {
    return 'Please choose a stronger password (at least 8 characters).'
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('security purposes')) {
    return 'Too many requests right now. Please wait a moment and try again.'
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Could not reach Supabase. Please check your connection and try again.'
  }
  return rawMessage
}
