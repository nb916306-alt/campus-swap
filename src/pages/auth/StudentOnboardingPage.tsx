import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Camera, GraduationCap, ImagePlus, Trash2, User } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { UserAvatar } from '@/components/auth/UserAvatar'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassInput, GlassInputError } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { useAuth } from '@/context/AuthContext'
import { CAMPUSES, DEPARTMENTS, SEMESTERS } from '@/data/campuses'
import { fetchColleges } from '@/lib/colleges'
import { prepareAvatarImage, type PreparedListingImage } from '@/lib/image'
import {
  AVATARS_BUCKET,
  deleteStorageFilesByPublicUrls,
  uploadAvatarImage,
} from '@/lib/storage'
import type { Campus, CampusId } from '@/types/marketplace'

interface StudentOnboardingPageProps {
  onComplete: () => void
  onCancel?: () => void
}

export function StudentOnboardingPage({ onComplete, onCancel }: StudentOnboardingPageProps) {
  const { user, profile, saveStudentProfile, isConfigured } = useAuth()
  const isEditing = Boolean(profile?.onboardingCompleted)

  const galleryInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const pendingAvatarRef = useRef<PreparedListingImage | null>(null)

  const defaultName =
    profile?.fullName ??
    (typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '')

  const [colleges, setColleges] = useState<Campus[]>(CAMPUSES)
  const [fullName, setFullName] = useState(defaultName)
  const [collegeId, setCollegeId] = useState<CampusId>(profile?.collegeId ?? 'jssateb')
  const [department, setDepartment] = useState<string>(profile?.department ?? 'CSE')
  const [semester, setSemester] = useState<string>(
    profile?.semester ? String(profile.semester) : '4',
  )
  const [existingAvatarUrl, setExistingAvatarUrl] = useState<string | null>(
    profile?.avatarUrl ?? null,
  )
  const [pendingAvatar, setPendingAvatar] = useState<PreparedListingImage | null>(null)
  const [processingAvatar, setProcessingAvatar] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchColleges().then((rows) => {
      if (active) setColleges(rows)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    pendingAvatarRef.current = pendingAvatar
  }, [pendingAvatar])

  useEffect(() => {
    return () => {
      if (pendingAvatarRef.current) {
        URL.revokeObjectURL(pendingAvatarRef.current.previewUrl)
      }
    }
  }, [])

  const collegeOptions = colleges.map((c) => ({
    value: c.id,
    label: c.active ? c.name : `${c.shortName} — ${c.city}`,
    disabled: !c.active,
  }))

  const handleAvatarSelection = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setErrorMsg(null)
    setProcessingAvatar(true)
    try {
      const prepared = await prepareAvatarImage(file)
      if (pendingAvatarRef.current) {
        URL.revokeObjectURL(pendingAvatarRef.current.previewUrl)
      }
      setPendingAvatar(prepared)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process selected photo.')
    } finally {
      setProcessingAvatar(false)
    }
  }

  const handleRemoveAvatar = () => {
    if (pendingAvatar) {
      URL.revokeObjectURL(pendingAvatar.previewUrl)
      setPendingAvatar(null)
    }
    setExistingAvatarUrl(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMsg(null)

    if (fullName.trim().length < 2) {
      setErrorMsg('Enter your full name.')
      return
    }
    if (!collegeId || !department || !semester) {
      setErrorMsg('Select your college, department, and semester.')
      return
    }

    setSubmitting(true)
    const previousAvatarUrl = profile?.avatarUrl ?? null
    let nextAvatarUrl: string | null = existingAvatarUrl

    if (pendingAvatar && user) {
      const uploadRes = await uploadAvatarImage(user.id, pendingAvatar)
      if (uploadRes.error || !uploadRes.url) {
        setSubmitting(false)
        setErrorMsg(
          `Avatar upload failed: ${uploadRes.error ?? 'Unknown error'}. Make sure supabase/phase3d.sql has been run in your Supabase SQL Editor.`,
        )
        return
      }
      nextAvatarUrl = uploadRes.url
    }

    const result = await saveStudentProfile({
      fullName: fullName.trim(),
      collegeId,
      department,
      semester: Number(semester),
      avatarUrl: nextAvatarUrl,
    })
    setSubmitting(false)

    if (result.error) {
      setErrorMsg(result.error)
      return
    }

    if (previousAvatarUrl && previousAvatarUrl !== nextAvatarUrl) {
      await deleteStorageFilesByPublicUrls(AVATARS_BUCKET, [previousAvatarUrl])
    }

    onComplete()
  }

  const previewAvatarUrl = pendingAvatar?.previewUrl ?? existingAvatarUrl

  return (
    <AuthLayout
      title={isEditing ? 'Edit Student Profile' : 'Student Profile'}
      subtitle={
        isEditing
          ? 'Update your photo, college, branch, and semester.'
          : 'Tell CampusSwap your college, branch, and semester.'
      }
      onBack={onCancel}
    >
      <div className="flex items-center gap-2 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] px-3.5 py-2.5 text-xs text-[var(--cs-ink-secondary)]">
        <GraduationCap className="size-4 shrink-0 text-[var(--cs-campus-indigo)]" />
        <span>
          Initial launch campus: <strong className="text-[var(--cs-ink)]">JSSATEB, Bengaluru</strong>
        </span>
      </div>

      {/* Profile Photo Picker (max 512px) */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-muted)] p-3.5">
        <div className="flex items-center gap-3.5">
          <UserAvatar src={previewAvatarUrl} name={fullName} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[var(--cs-ink)]">Profile Photo</p>
            <p className="mt-0.5 text-[11px] text-[var(--cs-ink-muted)]">
              Resized to 512px max and shown on your Profile &amp; seller card.
            </p>
          </div>
        </div>

        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleAvatarSelection}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="user"
          className="hidden"
          onChange={handleAvatarSelection}
        />

        <div className="flex flex-wrap gap-2">
          <GlassButton
            type="button"
            material="clear"
            size="sm"
            pull={false}
            icon={<ImagePlus />}
            disabled={processingAvatar || submitting}
            onClick={() => galleryInputRef.current?.click()}
          >
            {processingAvatar ? 'Optimizing...' : 'Gallery'}
          </GlassButton>

          <GlassButton
            type="button"
            material="clear"
            size="sm"
            pull={false}
            icon={<Camera />}
            disabled={processingAvatar || submitting}
            onClick={() => cameraInputRef.current?.click()}
          >
            Camera
          </GlassButton>

          {previewAvatarUrl && (
            <GlassButton
              type="button"
              material="clear"
              size="sm"
              pull={false}
              icon={<Trash2 />}
              disabled={processingAvatar || submitting}
              className="text-[var(--cs-danger)]"
              onClick={handleRemoveAvatar}
            >
              Remove
            </GlassButton>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field name="fullName" className="flex flex-col gap-1.5">
          <FieldLabel className="px-1 text-xs font-semibold text-[var(--cs-ink)]">
            Display Name
          </FieldLabel>
          <GlassInput
            size="lg"
            type="text"
            required
            minLength={2}
            placeholder="Your full name"
            value={fullName}
            onValueChange={setFullName}
            start={<User />}
            className="w-full"
          />
          <GlassInputError match="valueMissing">Enter your name.</GlassInputError>
          <GlassInputError match="tooShort">Name is too short.</GlassInputError>
        </Field>

        <GlassSelect
          label="College"
          options={collegeOptions}
          value={collegeId}
          onValueChange={(next) => {
            if (next) setCollegeId(next as CampusId)
          }}
          className="w-full"
        />

        <GlassSelect
          label="Department / Branch"
          options={DEPARTMENTS}
          value={department}
          onValueChange={(next) => {
            if (next) setDepartment(next)
          }}
          className="w-full"
        />

        <GlassSelect
          label="Current Semester"
          options={SEMESTERS}
          value={semester}
          onValueChange={(next) => {
            if (next) setSemester(next)
          }}
          className="w-full"
        />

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
          disabled={submitting || processingAvatar || !isConfigured}
          className="mt-1 w-full justify-center bg-[var(--cs-primary-btn)] text-[var(--cs-primary-btn-ink)]"
        >
          {submitting
            ? 'Saving profile...'
            : isEditing
              ? 'Save Profile'
              : 'Complete Onboarding'}
        </GlassButton>
      </form>
    </AuthLayout>
  )
}
