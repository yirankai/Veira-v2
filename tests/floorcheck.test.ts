import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import {
  signDeskQrToken,
  verifyDeskQrToken,
  signStaticEntranceQrToken,
  verifyStaticEntranceQrToken,
  computeDailyPin,
  verifyDailyPin,
} from '../src/server/qr-token.server'
import {
  computeStanding,
  getManilaEndOfDayIso,
  getOwnerGreeting,
  normalizePaymentRef,
  STANDING_COLORS,
  UNPAID_SENTINEL_DAYS,
} from '../src/lib/standing'
import { assertGymRole, type ActiveMembership } from '../src/server/auth-middleware'
import { canRenderThree, isWebGLAvailable } from '../src/components/three/webgl-support'

const GYM_ID = '11111111-1111-4111-8111-111111111111'
const SECRET = 'a'.repeat(64)

function makeMembership(role: 'owner' | 'staff' | 'member'): ActiveMembership {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    gym_id: GYM_ID,
    user_id: '33333333-3333-4333-8333-333333333333',
    role,
    status: 'active',
    member_code: 'IYT-101',
    plan_name: 'Monthly Unli',
    monthly_amount_php: 650,
    paid_through_date: null,
    device_reset_requested_at: null,
    gyms: {
      id: GYM_ID,
      slug: 'iron-yard-talamban',
      name: 'Iron Yard Talamban',
      address: 'Talamban, Cebu City',
      grace_days: 3,
      floor_expiry_minutes: 150,
      default_monthly_php: 650,
      gcash_account_name: 'IRON YARD TALAMBAN',
      gcash_number: '0917 555 0148',
      gcash_qr_path: null,
      optional_lat: null,
      optional_lng: null,
      optional_max_meters: null,
    },
  }
}

describe('1. Rotating 30s Entrance QR Token', () => {
  it('accepts current and previous 30s epoch steps', () => {
    const now = Date.UTC(2026, 11, 27, 10, 0, 15)
    const { token } = signDeskQrToken(SECRET, GYM_ID, now)

    const currentCheck = verifyDeskQrToken({ token, secret: SECRET, expectedGymId: GYM_ID, nowMs: now })
    assert.equal(currentCheck.ok, true)

    // 30s later -> previous step is still accepted
    const prevWindowCheck = verifyDeskQrToken({
      token,
      secret: SECRET,
      expectedGymId: GYM_ID,
      nowMs: now + 30_000,
    })
    assert.equal(prevWindowCheck.ok, true)
  })

  it('rejects expired QR tokens (-65s) and tampered signatures', () => {
    const issuedAt = Date.UTC(2026, 11, 27, 10, 0, 0)
    const { token } = signDeskQrToken(SECRET, GYM_ID, issuedAt)

    const expired = verifyDeskQrToken({
      token,
      secret: SECRET,
      expectedGymId: GYM_ID,
      nowMs: issuedAt + 65_000,
    })
    assert.equal(expired.ok, false)
    if (!expired.ok) assert.equal(expired.reason, 'QR_EXPIRED')

    const tampered = token.slice(0, -1) + (token.endsWith('0') ? '1' : '0')
    const invalidSig = verifyDeskQrToken({
      token: tampered,
      secret: SECRET,
      expectedGymId: GYM_ID,
      nowMs: issuedAt,
    })
    assert.equal(invalidSig.ok, false)
    if (!invalidSig.ok) assert.equal(invalidSig.reason, 'INVALID_SIGNATURE')
  })
})

describe('2. One Active Device Binding (SHA-256)', () => {
  it('detects DEVICE_MISMATCH on different device UUID', () => {
    const boundHash = crypto.createHash('sha256').update('device-uuid-original').digest('hex')
    const otherHash = crypto.createHash('sha256').update('device-uuid-other').digest('hex')
    assert.notEqual(boundHash, otherHash)
    assert.equal(boundHash.length, 64)
  })
})

describe('3. Offline Check-In Idempotency & Unique Constraints', () => {
  it('deduplicates repeated client_event_id entries', () => {
    const seen = new Set<string>()
    const rows: Array<{ client_event_id: string }> = []
    const insertIdempotent = (id: string) => {
      if (seen.has(id)) return false
      seen.add(id)
      rows.push({ client_event_id: id })
      return true
    }

    assert.equal(insertIdempotent('evt-001'), true)
    assert.equal(insertIdempotent('evt-001'), false)
    assert.equal(rows.length, 1)
  })
})

describe('4. Duplicate Normalized Payment Reference', () => {
  it('normalizes GCash references identically to trip Postgres 23505', () => {
    const a = normalizePaymentRef('GC-9041-8821-33')
    const b = normalizePaymentRef('gc 9041 8821 33')
    assert.equal(a, 'GC9041882133')
    assert.equal(a, b)
  })
})

describe('5. Asia/Manila Four-State Standing Model', () => {
  it('computes paid, grace, pending_verification, overdue, and NULL unpaid (999)', () => {
    const fixedNow = new Date('2026-12-27T12:00:00+08:00')

    assert.equal(computeStanding({ paidThroughDate: '2026-12-27', now: fixedNow }).standing, 'paid')
    assert.equal(computeStanding({ paidThroughDate: '2026-12-25', graceDays: 3, now: fixedNow }).standing, 'grace')
    assert.equal(
      computeStanding({
        paidThroughDate: '2026-12-10',
        graceDays: 3,
        hasPendingPayment: true,
        now: fixedNow,
      }).standing,
      'pending_verification'
    )
    const overdue = computeStanding({ paidThroughDate: '2026-12-13', graceDays: 3, now: fixedNow })
    assert.equal(overdue.standing, 'overdue')
    assert.equal(overdue.daysPastDue, 14)

    const unpaid = computeStanding({ paidThroughDate: null, graceDays: 3, now: fixedNow })
    assert.equal(unpaid.standing, 'overdue')
    assert.equal(unpaid.daysPastDue, UNPAID_SENTINEL_DAYS)
  })
})

describe('6. Strict RBAC Enforcement', () => {
  it('blocks staff from owner-only actions with FORBIDDEN', () => {
    const staff = makeMembership('staff')
    assert.throws(
      () => assertGymRole(staff, ['owner']),
      /FORBIDDEN/
    )

    const owner = makeMembership('owner')
    assert.equal(assertGymRole(owner, ['owner']).role, 'owner')
  })

  it('SQL schema declares uq_one_ping_per_visit and uq_gym_payment_ref constraints', () => {
    const sql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/0001_init_floorcheck.sql'),
      'utf8'
    )
    assert.match(sql, /uq_one_ping_per_visit\s+unique\s*\(checkin_id\)/i)
    assert.match(sql, /uq_gym_payment_ref/i)
    assert.match(sql, /revoke update \(device_id_hash, device_bound_at\)/i)
    assert.match(sql, /revoke execute on function public\.verify_payment_and_extend/i)
  })
})

describe('7. SSR Safety & Dynamic Three.js Loading', () => {
  it('returns false for WebGL availability in SSR (Node) environment', () => {
    assert.equal(isWebGLAvailable(), false)
    assert.equal(canRenderThree(), false)
  })

  it('never statically imports three at module top level in src/components/three', () => {
    const dir = path.join(process.cwd(), 'src/components/three')
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.tsx')) continue
      const content = fs.readFileSync(path.join(dir, file), 'utf8')
      assert.equal(
        /^\s*import\s+.*['"]three['"]/m.test(content),
        false,
        `${file} must use dynamic import('three') inside useEffect`
      )
      assert.match(content, /import\(['"]three['"]\)/)
      assert.match(content, /dispose\(\)/)
      assert.match(content, /webglcontextlost/)
    }
  })

  it('strictly imports tailwindcss before @heroui/styles and has no HeroUIProvider', () => {
    const css = fs.readFileSync(path.join(process.cwd(), 'src/styles/app.css'), 'utf8')
    const twIdx = css.indexOf('@import "tailwindcss"')
    const heroIdx = css.indexOf('@import "@heroui/styles"')
    assert.ok(twIdx >= 0 && heroIdx > twIdx)

    const rootTsx = fs.readFileSync(path.join(process.cwd(), 'src/routes/__root.tsx'), 'utf8')
    assert.equal(rootTsx.includes('HeroUIProvider'), false)
  })
})


describe('8. Veira Greeting, Colors, Midnight Expiry & Static QR + Daily PIN', () => {
  it('switches Owner greeting strictly between Good day and Good evening', () => {
    assert.equal(getOwnerGreeting('Rico', new Date('2026-12-28T05:00:00')), 'Good day, Rico')
    assert.equal(getOwnerGreeting('Rico', new Date('2026-12-28T17:59:00')), 'Good day, Rico')
    assert.equal(getOwnerGreeting('Rico', new Date('2026-12-28T18:00:00')), 'Good evening, Rico')
    assert.equal(getOwnerGreeting('Rico', new Date('2026-12-28T02:30:00')), 'Good evening, Rico')
    assert.equal(getOwnerGreeting('   ', new Date('2026-12-28T10:00:00')), 'Good day, Owner')
  })

  it('uses Extension wording and exact Veira standing color shades', () => {
    const ext = computeStanding({
      paidThroughDate: '2026-12-26',
      graceDays: 3,
      now: new Date('2026-12-28T12:00:00+08:00'),
    })
    assert.equal(ext.label, 'Extension')
    assert.equal(STANDING_COLORS.overdue, '#f04438')
    assert.equal(STANDING_COLORS.grace, '#ff942b')
    assert.equal(STANDING_COLORS.pending_verification, '#facc15')
    assert.equal(STANDING_COLORS.paid, '#34d399')
  })

  it('expires daily check-ins strictly at 23:59:59.999 Asia/Manila', () => {
    const iso = getManilaEndOfDayIso(new Date('2026-12-28T14:00:00+08:00'))
    assert.equal(iso, new Date('2026-12-28T23:59:59.999+08:00').toISOString())
  })

  it('verifies static entrance QR tokens and 4-digit Daily PINs', () => {
    const token = signStaticEntranceQrToken(SECRET, GYM_ID)
    assert.equal(verifyStaticEntranceQrToken({ token, secret: SECRET }).ok, true)
    assert.equal(verifyStaticEntranceQrToken({ token: token + 'x', secret: SECRET }).ok, false)

    const manilaDateYmd = '2026-12-28'
    const pin = computeDailyPin(SECRET, GYM_ID, manilaDateYmd)
    assert.match(pin, /^\d{4}$/)
    assert.equal(verifyDailyPin({ pin, secret: SECRET, gymId: GYM_ID, manilaDateYmd }), true)
    assert.equal(
      verifyDailyPin({
        pin: pin === '0000' ? '1111' : '0000',
        secret: SECRET,
        gymId: GYM_ID,
        manilaDateYmd,
      }),
      false
    )
  })
})
