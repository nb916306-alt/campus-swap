import type { Session, User } from '@supabase/supabase-js'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  isSupabaseConfigured,
  supabase,
  SUPABASE_CONFIG_ERROR,
} from '@/lib/supabase'
import type { CampusId } from '@/types/marketplace'

export interface StudentProfile {
  id: string
  fullName: string
  email: string
  collegeId: CampusId | null
  department: string | null
  semester: number | null
  avatarUrl: string | null
  isVerified: boolean
  onboardingCompleted: boolean
}

export type AuthView =
  | 'welcome'
  | 'login'
  | 'signup'
  | 'forgot-password'
  | 'verify-email'
  | 'onboarding'

interface AuthResult {
  error: string | null
  needsEmailVerification?: boolean
}

interface SaveProfileInput {
  fullName: string
  collegeId: CampusId
  department: string
  semester: number
  avatarUrl?: string | null
}

interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: StudentProfile | null
  loading: boolean
  isConfigured: boolean
  isEmailVerified: boolean
  needsOnboarding: boolean
  pendingVerificationEmail: string | null
  isRecoveryMode: boolean
  signIn: (email: string, password: string) => Promise<AuthResult>
  signUp: (email: string, password: string, fullName: string) => Promise<AuthResult>
  signOut: () => Promise<AuthResult>
  sendPasswordReset: (email: string) => Promise<AuthResult>
  updatePassword: (newPassword: string) => Promise<AuthResult>
  resendVerification: (email: string) => Promise<AuthResult>
  refreshSession: () => Promise<void>
  saveStudentProfile: (input: SaveProfileInput) => Promise<AuthResult>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function formatAuthError(rawMessage: string): string {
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<StudentProfile | null>(null)
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured)
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null)
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(false)

  const fetchProfile = useCallback(async (userId: string) => {
    if (!supabase) return
    let { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, college_id, department, semester, avatar_url, is_verified, onboarding_completed')
      .eq('id', userId)
      .maybeSingle()

    if (error && error.message.toLowerCase().includes('avatar_url')) {
      const fallback = await supabase
        .from('profiles')
        .select('id, full_name, email, college_id, department, semester, is_verified, onboarding_completed')
        .eq('id', userId)
        .maybeSingle()
      data = fallback.data as typeof data
      error = fallback.error
    }

    if (error || !data) {
      setProfile(null)
      return
    }

    setProfile({
      id: data.id as string,
      fullName: (data.full_name as string) ?? '',
      email: (data.email as string) ?? '',
      collegeId: (data.college_id as CampusId | null) ?? null,
      department: (data.department as string | null) ?? null,
      semester: data.semester != null ? Number(data.semester) : null,
      avatarUrl: (data.avatar_url as string | null) ?? null,
      // Never auto-mark verified; trust only persisted database verification state
      isVerified: Boolean(data.is_verified),
      onboardingCompleted: Boolean(data.onboarding_completed),
    })
  }, [])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let mounted = true

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return
      setSession(data.session)
      if (data.session?.user) {
        await fetchProfile(data.session.user.id)
      }
      if (mounted) setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (event, nextSession) => {
        if (!mounted) return
        setSession(nextSession)
        if (event === 'PASSWORD_RECOVERY') {
          setIsRecoveryMode(true)
        }
        if (nextSession?.user) {
          await fetchProfile(nextSession.user.id)
        } else {
          setProfile(null)
        }
        setLoading(false)
      },
    )

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [fetchProfile])

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
    const cleanEmail = email.trim()
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    })
    if (error) {
      const lower = error.message.toLowerCase()
      if (lower.includes('email not confirmed')) {
        setPendingVerificationEmail(cleanEmail)
        return {
          error: formatAuthError(error.message),
          needsEmailVerification: true,
        }
      }
      return { error: formatAuthError(error.message) }
    }
    if (data.user && !data.user.email_confirmed_at) {
      setPendingVerificationEmail(data.user.email ?? cleanEmail)
      return { error: null, needsEmailVerification: true }
    }
    return { error: null }
  }, [])

  const signUp = useCallback(
    async (email: string, password: string, fullName: string): Promise<AuthResult> => {
      if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
      const cleanEmail = email.trim()
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: window.location.origin,
        },
      })
      if (error) {
        return { error: formatAuthError(error.message) }
      }
      // Supabase returns empty identities when an account already exists with email confirmation enabled
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return { error: 'An account with this email already exists. Try logging in instead.' }
      }
      setPendingVerificationEmail(cleanEmail)
      return {
        error: null,
        needsEmailVerification: !data.session,
      }
    },
    [],
  )

  const signOut = useCallback(async (): Promise<AuthResult> => {
    if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
    const { error } = await supabase.auth.signOut()
    if (error) return { error: formatAuthError(error.message) }
    setSession(null)
    setProfile(null)
    setPendingVerificationEmail(null)
    setIsRecoveryMode(false)
    return { error: null }
  }, [])

  const sendPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin,
    })
    return { error: error ? formatAuthError(error.message) : null }
  }, [])

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthResult> => {
    if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (!error) setIsRecoveryMode(false)
    return { error: error ? formatAuthError(error.message) : null }
  }, [])

  const resendVerification = useCallback(async (email: string): Promise<AuthResult> => {
    if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    })
    return { error: error ? formatAuthError(error.message) : null }
  }, [])

  const refreshSession = useCallback(async () => {
    if (!supabase) return
    const { data } = await supabase.auth.getUser()
    if (data.user) {
      const { data: sessionData } = await supabase.auth.getSession()
      setSession(sessionData.session)
      await fetchProfile(data.user.id)
    }
  }, [fetchProfile])

  const saveStudentProfile = useCallback(
    async (input: SaveProfileInput): Promise<AuthResult> => {
      if (!supabase) return { error: SUPABASE_CONFIG_ERROR }
      const currentUser = session?.user
      if (!currentUser) {
        return { error: 'You must be signed in before completing your student profile.' }
      }

      const basePayload = {
        id: currentUser.id,
        full_name: input.fullName.trim(),
        email: currentUser.email ?? '',
        college_id: input.collegeId,
        department: input.department,
        semester: input.semester,
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      }

      const fullPayload =
        input.avatarUrl !== undefined
          ? { ...basePayload, avatar_url: input.avatarUrl }
          : basePayload

      let { data, error } = await supabase
        .from('profiles')
        .upsert(fullPayload, { onConflict: 'id' })
        .select('id, full_name, email, college_id, department, semester, avatar_url, is_verified, onboarding_completed')
        .single()

      if (error && error.message.toLowerCase().includes('avatar_url')) {
        const fallback = await supabase
          .from('profiles')
          .upsert(basePayload, { onConflict: 'id' })
          .select('id, full_name, email, college_id, department, semester, is_verified, onboarding_completed')
          .single()
        data = fallback.data as typeof data
        error = fallback.error
      }

      if (error) {
        return { error: formatAuthError(error.message) }
      }

      setProfile((prev) => ({
        id: currentUser.id,
        fullName: (data?.full_name as string) ?? basePayload.full_name,
        email: (data?.email as string) ?? basePayload.email,
        collegeId: (data?.college_id as CampusId) ?? input.collegeId,
        department: (data?.department as string) ?? input.department,
        semester: data?.semester != null ? Number(data.semester) : input.semester,
        avatarUrl:
          data && 'avatar_url' in data
            ? ((data.avatar_url as string | null) ?? null)
            : (input.avatarUrl !== undefined ? input.avatarUrl : (prev?.avatarUrl ?? null)),
        isVerified: Boolean(data?.is_verified),
        onboardingCompleted: Boolean(data?.onboarding_completed ?? true),
      }))

      return { error: null }
    },
    [session],
  )

  const user = session?.user ?? null
  const isEmailVerified = Boolean(user?.email_confirmed_at)
  const needsOnboarding = Boolean(user && isEmailVerified && (!profile || !profile.onboardingCompleted))

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      profile,
      loading,
      isConfigured: isSupabaseConfigured,
      isEmailVerified,
      needsOnboarding,
      pendingVerificationEmail,
      isRecoveryMode,
      signIn,
      signUp,
      signOut,
      sendPasswordReset,
      updatePassword,
      resendVerification,
      refreshSession,
      saveStudentProfile,
    }),
    [
      session,
      user,
      profile,
      loading,
      isEmailVerified,
      needsOnboarding,
      pendingVerificationEmail,
      isRecoveryMode,
      signIn,
      signUp,
      signOut,
      sendPasswordReset,
      updatePassword,
      resendVerification,
      refreshSession,
      saveStudentProfile,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
