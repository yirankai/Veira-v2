export type GymRole = 'owner' | 'staff' | 'member'
export type MembershipStatus = 'active' | 'frozen' | 'archived'
export type CheckinSource = 'qr_scan' | 'staff_manual' | 'offline_sync'
export type PaymentMethod = 'cash' | 'gcash' | 'maya' | 'bank'
export type PaymentVerification = 'pending_verification' | 'verified' | 'rejected'
export type FloorStanding = 'paid' | 'grace' | 'pending_verification' | 'overdue'
export type WorkoutFocus = 'upper' | 'lower' | 'cardio' | 'full_body'

export const WORKOUT_FOCUS_OPTIONS: Array<{
  id: WorkoutFocus
  label: string
  hint: string
}> = [
  { id: 'upper', label: 'Upper', hint: 'Chest · Back · Arms' },
  { id: 'lower', label: 'Lower', hint: 'Legs · Glutes' },
  { id: 'cardio', label: 'Cardio', hint: 'Treadmill · Bike' },
  { id: 'full_body', label: 'Full Body', hint: 'Mixed session' },
]

export const MANILA_TZ = 'Asia/Manila'
export const UNPAID_SENTINEL_DAYS = 999

export interface StandingResult {
  standing: FloorStanding
  daysPastDue: number
  label: string
  detail: string
  sortRank: number
  colorHex: string
}

/**
 * Returns today's calendar date (YYYY-MM-DD) strictly in Asia/Manila timezone.
 */
export function getManilaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MANILA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970'
  const m = parts.find((p) => p.type === 'month')?.value ?? '01'
  const d = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${y}-${m}-${d}`
}

/**
 * Returns the end of the current calendar day (23:59:59.999) in Asia/Manila (+08:00)
 * as a UTC ISO timestamp. Used so daily check-in sessions clear automatically at midnight.
 */
export function getManilaEndOfDayIso(now: Date = new Date()): string {
  const todayYmd = getManilaToday(now)
  return new Date(`${todayYmd}T23:59:59.999+08:00`).toISOString()
}

/**
 * Time-based greeting for the Owner header ("Good day" 5:00 AM–5:59 PM, "Good evening" 6:00 PM–4:59 AM).
 */
export function getOwnerGreeting(ownerName = 'Owner', now: Date = new Date()): string {
  const hour = now.getHours()
  const phrase = hour >= 18 || hour < 5 ? 'Good evening' : 'Good day'
  const cleanName = ownerName.trim() || 'Owner'
  return `${phrase}, ${cleanName}`
}

/**
 * Difference in calendar days: (a - b) where both are YYYY-MM-DD.
 */
export function diffDateDays(aYmd: string, bYmd: string): number {
  const [ay, am, ad] = aYmd.split('-').map(Number)
  const [by, bm, bd] = bYmd.split('-').map(Number)
  const aUtc = Date.UTC(ay, am - 1, ad)
  const bUtc = Date.UTC(by, bm - 1, bd)
  return Math.round((aUtc - bUtc) / 86_400_000)
}

export function computeDaysPastDue(
  paidThroughDate: string | null | undefined,
  now: Date = new Date()
): number {
  if (!paidThroughDate) return UNPAID_SENTINEL_DAYS
  const today = getManilaToday(now)
  const diff = diffDateDays(today, paidThroughDate)
  return diff > 0 ? diff : 0
}

export function computeStanding(params: {
  paidThroughDate: string | null | undefined
  graceDays?: number
  hasPendingPayment?: boolean
  now?: Date
}): StandingResult {
  const graceDays = params.graceDays ?? 3
  const daysPastDue = computeDaysPastDue(params.paidThroughDate, params.now)

  if (params.hasPendingPayment) {
    return {
      standing: 'pending_verification',
      daysPastDue,
      label: 'Pending Verification',
      detail: 'Payment proof submitted — awaiting owner check',
      sortRank: 3,
      colorHex: '#facc15',
    }
  }

  if (daysPastDue === 0) {
    return {
      standing: 'paid',
      daysPastDue: 0,
      label: 'Paid',
      detail: params.paidThroughDate ? `Paid through ${params.paidThroughDate}` : 'Active',
      sortRank: 4,
      colorHex: '#34d399',
    }
  }

  if (daysPastDue <= graceDays) {
    return {
      standing: 'grace',
      daysPastDue,
      label: 'Extension',
      detail: `Day ${daysPastDue} of ${graceDays} extension`,
      sortRank: 2,
      colorHex: '#ff942b',
    }
  }

  return {
    standing: 'overdue',
    daysPastDue,
    label: daysPastDue >= UNPAID_SENTINEL_DAYS ? 'Unpaid' : 'Overdue',
    detail:
      daysPastDue >= UNPAID_SENTINEL_DAYS
        ? 'Unpaid (no payment recorded)'
        : `${daysPastDue} ${daysPastDue === 1 ? 'day' : 'days'} overdue`,
    sortRank: 1,
    colorHex: '#f04438',
  }
}

export const STANDING_RANK: Record<FloorStanding, number> = {
  overdue: 1,
  grace: 2,
  pending_verification: 3,
  paid: 4,
}

export const STANDING_COLORS: Record<FloorStanding, string> = {
  overdue: '#f04438',
  grace: '#ff942b',
  pending_verification: '#facc15',
  paid: '#34d399',
}

export const STANDING_BADGE_CLASSES: Record<FloorStanding, string> = {
  overdue: 'bg-red-500/15 text-red-400 ring-1 ring-red-500/40',
  grace: 'bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/40',
  pending_verification: 'bg-yellow-500/15 text-yellow-300 ring-1 ring-yellow-500/40',
  paid: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40',
}

export function formatPhp(amount: number): string {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount)
}

export function normalizePaymentRef(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function formatManilaTime(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: MANILA_TZ,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date)
}

export function formatOverdueShort(daysPastDue: number): string {
  if (daysPastDue >= UNPAID_SENTINEL_DAYS) return 'Unpaid'
  if (daysPastDue <= 0) return 'Paid'
  return `Day ${daysPastDue}`
}
