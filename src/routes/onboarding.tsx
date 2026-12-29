import { useState, type FormEvent } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Input, Label, TextField, Checkbox } from '@heroui/react'
import { Camera, KeyRound, ShieldCheck, Smartphone } from 'lucide-react'
import { VeiraLogo } from '@/components/VeiraLogo'
import { PrivacyNoticeModal } from '@/components/PrivacyNoticeModal'
import { getOrCreateDeviceToken } from '@/lib/device-token'
import { PRIVACY_VERSION } from '@/lib/schemas'
import { completeOnboardingFn, getMeFn } from '@/features/onboarding/onboarding.functions'
import { redeemGymInviteFn } from '@/features/invites/invites.functions'
import { createBrowserSupabase, isSupabaseConfigured } from '@/lib/supabase/client'

export const Route = createFileRoute('/onboarding')({
  component: OnboardingPage,
})

function OnboardingPage() {
  const navigate = useNavigate()
  const meQuery = useQuery({
    queryKey: ['veira-me'],
    queryFn: () => getMeFn(),
    retry: false,
  })
  const needsInvite = !meQuery.isLoading && !meQuery.data?.membership

  const [inviteCode, setInviteCode] = useState('')
  const [fullName, setFullName] = useState('')
  const [nickname, setNickname] = useState('')
  const [phone, setPhone] = useState('')
  const [avatarPath, setAvatarPath] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [privacyAccepted, setPrivacyAccepted] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleAvatarUpload = async (file: File) => {
    if (!isSupabaseConfigured()) return
    setUploading(true)
    setError(null)
    try {
      const supabase = createBrowserSupabase()
      const { data: userRes } = await supabase.auth.getUser()
      const uid = userRes.user?.id
      if (!uid) throw new Error('Please sign in first.')

      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
      const path = `${uid}/avatar-${Date.now()}.${ext}`
      const { error: uploadErr } = await supabase.storage
        .from('member-avatars')
        .upload(path, file, { upsert: true })

      if (uploadErr) throw uploadErr
      setAvatarPath(path)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (needsInvite && inviteCode.trim().length < 4) {
      setError('Enter the invite code from your gym owner to continue.')
      return
    }

    if (!privacyAccepted) {
      setError('Please accept the R.A. 10173 Privacy Notice to continue.')
      return
    }

    setSubmitting(true)
    try {
      let redeemedRole: 'member' | 'staff' | 'owner' | null = null
      if (needsInvite) {
        const inviteRes = await redeemGymInviteFn({
          data: { code: inviteCode.trim() },
        })
        redeemedRole = inviteRes.role
      }

      const deviceToken = await getOrCreateDeviceToken()
      const res = await completeOnboardingFn({
        data: {
          fullName,
          nickname: nickname || null,
          phone: phone || null,
          avatarPath,
          deviceToken,
          privacyAccepted: true,
          privacyVersion: PRIVACY_VERSION,
        },
      })
      const targetRole = redeemedRole ?? res.role
      const targetPath =
        targetRole === 'owner' ? '/owner' : targetRole === 'staff' ? '/staff' : '/member'
      navigate({ to: targetPath as '/member' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete onboarding.')
    } finally {
      setSubmitting(false)
    }
  }

  const inputStyle = {
    background: 'rgba(0,0,0,0.28)',
    border: '1px solid var(--fc-rule)',
    color: 'var(--fc-ink)',
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <div className="fc-card rounded-[28px] p-6 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.85)]">
        <div className="mb-4 flex items-center gap-3">
          <VeiraLogo size={34} />
          <div>
            <p
              className="text-[10px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: 'var(--fc-ink-soft)' }}
            >
              Veira
            </p>
            <h1 className="fc-display text-[21px] leading-tight">Finish your setup</h1>
          </div>
        </div>

        <div className="fc-lit-rule mb-4" />

        <div className="mb-5 space-y-2">
          <div
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
            style={{
              background: 'rgba(255, 84, 13, 0.14)',
              border: '1px solid rgba(255, 148, 43, 0.32)',
              color: 'var(--heat-80)',
            }}
          >
            <Smartphone className="h-3.5 w-3.5" />
            {needsInvite ? 'Invite-only gym access' : 'One-time device binding'}
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--fc-ink-soft)' }}>
            {needsInvite
              ? 'Enter the invite code from your gym owner, then bind this phone to your membership.'
              : 'Bind this phone to your membership and review how Veira protects your privacy.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {needsInvite && (
            <div
              className="rounded-2xl p-3.5 space-y-1.5"
              style={{
                background: 'rgba(255, 84, 13, 0.08)',
                border: '1px solid rgba(255, 148, 43, 0.28)',
              }}
            >
              <label
                htmlFor="gym-invite-code"
                className="flex items-center gap-1.5 text-xs font-semibold"
                style={{ color: 'var(--heat-80)' }}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Gym Invite Code *
              </label>
              <input
                id="gym-invite-code"
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="e.g. IYT-4K9M2B"
                className="w-full rounded-xl border border-[var(--fc-rule)] bg-black/35 px-3.5 py-2.5 font-mono text-sm font-bold tracking-[0.16em] uppercase text-[var(--fc-ink)] outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--fc-ink-faint)]"
              />
            </div>
          )}

          <TextField name="fullName" isRequired value={fullName} onChange={setFullName}>
            <Label className="text-xs font-medium" style={{ color: 'var(--fc-ink-soft)' }}>
              Full name
            </Label>
            <Input
              placeholder="Juan dela Cruz"
              className="mt-1 w-full rounded-2xl px-3.5 py-2.5 text-sm outline-none"
              style={inputStyle}
            />
          </TextField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField name="nickname" value={nickname} onChange={setNickname}>
              <Label className="text-xs font-medium" style={{ color: 'var(--fc-ink-soft)' }}>
                Nickname (shown on floor)
              </Label>
              <Input
                placeholder="Jun"
                className="mt-1 w-full rounded-2xl px-3.5 py-2.5 text-sm outline-none"
                style={inputStyle}
              />
            </TextField>

            <TextField name="phone" value={phone} onChange={setPhone}>
              <Label className="text-xs font-medium" style={{ color: 'var(--fc-ink-soft)' }}>
                Mobile number (private)
              </Label>
              <Input
                placeholder="0917 000 0000"
                className="mt-1 w-full rounded-2xl px-3.5 py-2.5 text-sm outline-none"
                style={inputStyle}
              />
            </TextField>
          </div>

          <div
            className="rounded-2xl border border-dashed p-4"
            style={{
              borderColor: 'var(--fc-rule)',
              background: 'rgba(255,255,255,0.025)',
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-full"
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid var(--fc-rule)',
                    color: 'var(--fc-ink-soft)',
                  }}
                >
                  <Camera className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold">Selfie (optional)</p>
                  <p className="text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
                    {avatarPath ? 'Uploaded privately' : 'Helps front desk recognize you'}
                  </p>
                </div>
              </div>
              <label
                className="cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-85"
                style={{
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid var(--fc-rule)',
                  color: 'var(--fc-ink)',
                }}
              >
                {uploading ? 'Uploading…' : 'Upload'}
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void handleAvatarUpload(file)
                  }}
                />
              </label>
            </div>
          </div>

          <div
            className="rounded-2xl p-3.5"
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--fc-rule)',
            }}
          >
            <Checkbox isSelected={privacyAccepted} onChange={setPrivacyAccepted}>
              <span className="text-xs leading-relaxed" style={{ color: 'var(--fc-ink-soft)' }}>
                I accept the{' '}
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="font-semibold underline underline-offset-2"
                  style={{ color: 'var(--heat-80)' }}
                >
                  R.A. 10173 Privacy Notice
                </button>{' '}
                (hashed device binding).
              </span>
            </Checkbox>
          </div>

          {error && (
            <div
              className="rounded-2xl px-3.5 py-2.5 text-xs"
              style={{
                background: 'rgba(240, 68, 56, 0.14)',
                border: '1px solid rgba(240, 68, 56, 0.35)',
                color: '#ffb4ad',
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="fc-action-btn flex w-full items-center justify-center gap-2 py-3.5 text-sm font-bold disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {submitting
              ? needsInvite
                ? 'Joining gym…'
                : 'Binding phone…'
              : needsInvite
                ? 'Redeem Invite & Enter'
                : 'Bind This Phone & Enter'}
          </button>
        </form>
      </div>

      <p
        className="mt-6 text-center font-mono text-[10px] tracking-[0.12em]"
        style={{ color: 'var(--fc-ink-faint)' }}
      >
        R.A. 10173 privacy-minimized · Veira v0.1.0
      </p>

      <PrivacyNoticeModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onAccept={() => setPrivacyAccepted(true)}
      />
    </div>
  )
}
