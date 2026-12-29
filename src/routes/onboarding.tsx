import { useState, type FormEvent } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button, Input, Label, TextField, Checkbox } from '@heroui/react'
import { Camera, ShieldCheck, Smartphone } from 'lucide-react'
import { PrivacyNoticeModal } from '@/components/PrivacyNoticeModal'
import { getOrCreateDeviceToken } from '@/lib/device-token'
import { PRIVACY_VERSION } from '@/lib/schemas'
import { completeOnboardingFn } from '@/features/onboarding/onboarding.functions'
import { createBrowserSupabase, isSupabaseConfigured } from '@/lib/supabase/client'

export const Route = createFileRoute('/onboarding')({
  component: OnboardingPage,
})

function OnboardingPage() {
  const navigate = useNavigate()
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

    if (!privacyAccepted) {
      setError('Please accept the R.A. 10173 Privacy Notice to continue.')
      return
    }

    setSubmitting(true)
    try {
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
      navigate({ to: res.redirectTo as '/member' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete onboarding.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-10">
      <div className="rounded-2xl border border-white/10 bg-[#121720] p-6 shadow-xl">
        <div className="mb-5 space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
            <Smartphone className="h-3.5 w-3.5" />
            One-time device binding
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Finish your setup</h1>
          <p className="text-xs text-slate-400">
            Bind this phone to your membership and review how Veira protects your privacy.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <TextField name="fullName" isRequired value={fullName} onChange={setFullName}>
            <Label className="text-xs text-slate-300">Full name</Label>
            <Input
              placeholder="Juan dela Cruz"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white"
            />
          </TextField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField name="nickname" value={nickname} onChange={setNickname}>
              <Label className="text-xs text-slate-300">Nickname (shown on floor)</Label>
              <Input
                placeholder="Jun"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white"
              />
            </TextField>

            <TextField name="phone" value={phone} onChange={setPhone}>
              <Label className="text-xs text-slate-300">Mobile number (private)</Label>
              <Input
                placeholder="0917 000 0000"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white"
              />
            </TextField>
          </div>

          <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/5 text-slate-300">
                  <Camera className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-white">Selfie (optional)</p>
                  <p className="text-[11px] text-slate-400">
                    {avatarPath ? 'Uploaded privately' : 'Helps front desk recognize you quickly'}
                  </p>
                </div>
              </div>
              <label className="cursor-pointer rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15">
                {uploading ? 'Uploading...' : 'Upload'}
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

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <Checkbox isSelected={privacyAccepted} onChange={setPrivacyAccepted}>
              <span className="text-xs text-slate-300">
                I accept the{' '}
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="font-medium text-emerald-400 underline underline-offset-2"
                >
                  R.A. 10173 Privacy Notice
                </button>{' '}
                (hashed device binding).
              </span>
            </Checkbox>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          <Button type="submit" variant="primary" className="w-full" isPending={submitting}>
            <ShieldCheck className="mr-2 h-4 w-4" />
            Bind This Phone &amp; Enter
          </Button>
        </form>
      </div>

      <PrivacyNoticeModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onAccept={() => setPrivacyAccepted(true)}
      />
    </div>
  )
}
