import { useEffect, useState, type FormEvent } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Input, Label, TextField } from '@heroui/react'
import { Check, CheckCircle2, Copy, KeyRound, Plus, Settings, Trash2 } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import {
  getGymSettingsFn,
  updateGymSettingsFn,
} from '@/features/members/members.functions'
import {
  createGymInviteFn,
  listGymInvitesFn,
  revokeGymInviteFn,
} from '@/features/invites/invites.functions'
import { MANILA_TZ } from '@/lib/standing'

export const Route = createFileRoute('/owner/settings')({
  component: OwnerSettingsPage,
})

const OWNER_NAME_KEY = 'veira_owner_name_v1'

function formatExpiry(iso: string): string {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: MANILA_TZ,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso))
}

function OwnerSettingsPage() {
  const qc = useQueryClient()
  const query = useQuery({
    queryKey: ['gym-settings'],
    queryFn: () => getGymSettingsFn(),
  })
  const invitesQuery = useQuery({
    queryKey: ['gym-invites'],
    queryFn: () => listGymInvitesFn(),
  })

  const [ownerName, setOwnerName] = useState('Owner')
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [graceDays, setGraceDays] = useState('3')
  const [floorExpiryMinutes, setFloorExpiryMinutes] = useState('150')
  const [defaultMonthlyPhp, setDefaultMonthlyPhp] = useState('650')
  const [gcashAccountName, setGcashAccountName] = useState('')
  const [gcashNumber, setGcashNumber] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Invite generator state
  const [inviteLabel, setInviteLabel] = useState('')
  const [inviteHours, setInviteHours] = useState(48)
  const [generating, setGenerating] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    try {
      const savedOwner = window.localStorage.getItem(OWNER_NAME_KEY)
      if (savedOwner && savedOwner.trim()) setOwnerName(savedOwner.trim())
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    const s = query.data
    if (!s) return
    setName(s.name)
    setAddress(s.address)
    setGraceDays(String(s.graceDays))
    setFloorExpiryMinutes(String(s.floorExpiryMinutes))
    setDefaultMonthlyPhp(String(s.defaultMonthlyPhp))
    setGcashAccountName(s.gcashAccountName || '')
    setGcashNumber(s.gcashNumber || '')
  }, [query.data])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      try {
        window.localStorage.setItem(OWNER_NAME_KEY, ownerName.trim() || 'Owner')
      } catch {
        // ignore
      }
      await updateGymSettingsFn({
        data: {
          name,
          address,
          graceDays: Number(graceDays),
          floorExpiryMinutes: Number(floorExpiryMinutes),
          defaultMonthlyPhp: Number(defaultMonthlyPhp),
          gcashAccountName: gcashAccountName || null,
          gcashNumber: gcashNumber || null,
        },
      })
      setSaved(true)
      void qc.invalidateQueries({ queryKey: ['gym-settings'] })
      void qc.invalidateQueries({ queryKey: ['owner-summary'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.')
    } finally {
      setSaving(false)
    }
  }

  const handleGenerateInvite = async (e: FormEvent) => {
    e.preventDefault()
    setGenerating(true)
    setInviteError(null)
    try {
      await createGymInviteFn({
        data: {
          label: inviteLabel.trim() || null,
          expiresHours: inviteHours,
        },
      })
      setInviteLabel('')
      void qc.invalidateQueries({ queryKey: ['gym-invites'] })
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Unable to generate invite code.')
    } finally {
      setGenerating(false)
    }
  }

  const handleCopyInvite = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId(null), 1800)
    } catch {
      setInviteError(`Copy code: ${code}`)
    }
  }

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await revokeGymInviteFn({ data: { inviteId } })
      void qc.invalidateQueries({ queryKey: ['gym-invites'] })
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Unable to revoke invite.')
    }
  }

  return (
    <AppShell role="owner" gymName={name || query.data?.name} gymSlug={query.data?.slug}>
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <h1 className="fc-display flex items-center gap-2 text-2xl tracking-tight">
            <Settings className="h-5 w-5" style={{ color: 'var(--heat-62)' }} />
            Gym Profile &amp; Settings
          </h1>
          <p className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
            Configure your owner greeting name, extension window, default PHP rate, GCash payout details, and member invite codes.
          </p>
        </div>

        {/* Invite-Only Single-Use Member Codes */}
        <section className="fc-card space-y-4 p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="fc-display flex items-center gap-2 text-base">
                <KeyRound className="h-4 w-4" style={{ color: 'var(--heat-80)' }} />
                Invite Codes (Single-Use)
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                Generate an expiring code per member. Once redeemed, it can never be reused.
              </p>
            </div>
          </div>

          <form onSubmit={handleGenerateInvite} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto]">
            <input
              type="text"
              value={inviteLabel}
              onChange={(e) => setInviteLabel(e.target.value)}
              placeholder="Member name (optional hint)"
              className="w-full rounded-xl border border-[var(--fc-rule)] bg-black/25 px-3 py-2 text-sm text-[var(--fc-ink)] outline-none placeholder:text-[var(--fc-ink-faint)]"
            />
            <select
              value={inviteHours}
              onChange={(e) => setInviteHours(Number(e.target.value))}
              aria-label="Invite expiration"
              className="rounded-xl border border-[var(--fc-rule)] bg-black/25 px-3 py-2 text-xs font-medium text-[var(--fc-ink)] outline-none"
            >
              <option value={24}>Expires in 24h</option>
              <option value={48}>Expires in 48h</option>
              <option value={168}>Expires in 7 days</option>
            </select>
            <button
              type="submit"
              disabled={generating}
              className="fc-action-btn inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold whitespace-nowrap disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {generating ? 'Creating…' : 'Generate Code'}
            </button>
          </form>

          {inviteError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {inviteError}
            </div>
          )}

          <div
            className="fc-hairline-list overflow-hidden rounded-2xl"
            style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid var(--fc-rule)',
            }}
          >
            {invitesQuery.isLoading ? (
              <p className="px-4 py-5 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                Loading invite codes…
              </p>
            ) : invitesQuery.data && invitesQuery.data.length > 0 ? (
              invitesQuery.data.map((inv) => {
                const badgeStyle =
                  inv.status === 'active'
                    ? { color: '#34D399', bg: 'rgba(52,211,153,0.14)', border: 'rgba(52,211,153,0.3)' }
                    : inv.status === 'expired'
                      ? { color: '#F04438', bg: 'rgba(240,68,56,0.14)', border: 'rgba(240,68,56,0.3)' }
                      : { color: 'var(--fc-ink-soft)', bg: 'rgba(255,255,255,0.06)', border: 'var(--fc-rule)' }

                return (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold tracking-wider">
                          {inv.code}
                        </span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase"
                          style={{
                            color: badgeStyle.color,
                            background: badgeStyle.bg,
                            border: `1px solid ${badgeStyle.border}`,
                          }}
                        >
                          {inv.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
                        {inv.label ? `${inv.label} · ` : ''}
                        {inv.status === 'used' && inv.redeemedAt
                          ? `Redeemed ${formatExpiry(inv.redeemedAt)}`
                          : `Exp ${formatExpiry(inv.expiresAt)}`}
                      </p>
                    </div>

                    {inv.status === 'active' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyInvite(inv.id, inv.code)}
                          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-opacity hover:opacity-85"
                          style={{
                            background: 'rgba(255,255,255,0.07)',
                            border: '1px solid var(--fc-rule)',
                          }}
                        >
                          {copiedId === inv.id ? (
                            <>
                              <Check className="h-3 w-3 text-[#34D399]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRevokeInvite(inv.id)}
                          aria-label={`Revoke invite ${inv.code}`}
                          className="rounded-full p-1.5 transition-opacity hover:opacity-80"
                          style={{ color: 'var(--fc-ink-soft)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })
            ) : (
              <p className="px-4 py-5 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                No invite codes yet. Generate one above to invite a member.
              </p>
            )}
          </div>
        </section>

        <form onSubmit={handleSubmit} className="fc-card space-y-4 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField name="ownerName" value={ownerName} onChange={setOwnerName}>
              <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>Owner Name (Greeting)</Label>
              <Input
                placeholder="Your name"
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
              />
            </TextField>
            <TextField name="name" value={name} onChange={setName}>
              <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>Gym Name</Label>
              <Input className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm" />
            </TextField>
          </div>

          <TextField name="address" value={address} onChange={setAddress}>
            <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>Address / Location</Label>
            <Input className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm" />
          </TextField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextField name="graceDays" value={graceDays} onChange={setGraceDays}>
              <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>Extension Days (0–14)</Label>
              <Input
                type="number"
                min="0"
                max="14"
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm tabular-nums"
              />
            </TextField>
            <TextField
              name="floorExpiryMinutes"
              value={floorExpiryMinutes}
              onChange={setFloorExpiryMinutes}
            >
              <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>Floor Expiry (min)</Label>
              <Input
                type="number"
                min="30"
                max="480"
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm tabular-nums"
              />
            </TextField>
            <TextField
              name="defaultMonthlyPhp"
              value={defaultMonthlyPhp}
              onChange={setDefaultMonthlyPhp}
            >
              <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>Default Rate (PHP)</Label>
              <Input
                type="number"
                min="1"
                step="0.01"
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm tabular-nums"
              />
            </TextField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              name="gcashAccountName"
              value={gcashAccountName}
              onChange={setGcashAccountName}
            >
              <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>GCash Account Name</Label>
              <Input className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm" />
            </TextField>
            <TextField name="gcashNumber" value={gcashNumber} onChange={setGcashNumber}>
              <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>GCash Mobile Number</Label>
              <Input
                placeholder="09XX XXX XXXX"
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono text-sm"
              />
            </TextField>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {saved && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Gym profile &amp; settings saved.
            </div>
          )}

          <Button type="submit" variant="primary" isPending={saving}>
            Save Profile &amp; Settings
          </Button>
        </form>
      </div>
    </AppShell>
  )
}
