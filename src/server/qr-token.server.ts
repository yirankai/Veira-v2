import crypto from 'node:crypto'

export const QR_STEP_MS = 30_000
export const QR_TOKEN_VERSION = 'v1'

export interface ParsedQrToken {
  version: string
  gymId: string
  epochStep: number
  macHex16: string
}

export function getEpochStep30s(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / QR_STEP_MS)
}

export function computeQrMacHex16(
  secret: string,
  gymId: string,
  epochStep: number
): string {
  const payload = `${QR_TOKEN_VERSION}.${gymId}.${epochStep}`
  return crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex')
    .slice(0, 16)
}

export function signDeskQrToken(
  secret: string,
  gymId: string,
  nowMs: number = Date.now()
): { token: string; epochStep: number; expiresInSec: number } {
  const epochStep = getEpochStep30s(nowMs)
  const macHex16 = computeQrMacHex16(secret, gymId, epochStep)
  const token = `${QR_TOKEN_VERSION}.${gymId}.${epochStep}.${macHex16}`
  const stepEndMs = (epochStep + 1) * QR_STEP_MS
  const expiresInSec = Math.max(1, Math.ceil((stepEndMs - nowMs) / 1000))
  return { token, epochStep, expiresInSec }
}

export function parseQrToken(token: string): ParsedQrToken | null {
  const parts = token.trim().split('.')
  if (parts.length !== 4) return null
  const [version, gymId, stepStr, macHex16] = parts
  if (version !== QR_TOKEN_VERSION) return null
  if (!/^[0-9a-f-]{36}$/i.test(gymId)) return null
  if (!/^\d+$/.test(stepStr)) return null
  if (!/^[0-9a-f]{16}$/i.test(macHex16)) return null
  const epochStep = Number(stepStr)
  if (!Number.isSafeInteger(epochStep)) return null
  return { version, gymId, epochStep, macHex16: macHex16.toLowerCase() }
}

export function verifyDeskQrToken(params: {
  token: string
  secret: string
  expectedGymId?: string
  nowMs?: number
}): { ok: true; gymId: string; epochStep: number } | { ok: false; reason: string } {
  const parsed = parseQrToken(params.token)
  if (!parsed) {
    return { ok: false, reason: 'INVALID_FORMAT' }
  }

  if (params.expectedGymId && parsed.gymId !== params.expectedGymId) {
    return { ok: false, reason: 'GYM_MISMATCH' }
  }

  const currentStep = getEpochStep30s(params.nowMs ?? Date.now())
  // Accept ONLY current and immediately previous 30-second window
  if (parsed.epochStep !== currentStep && parsed.epochStep !== currentStep - 1) {
    return { ok: false, reason: 'QR_EXPIRED' }
  }

  const expectedHex = computeQrMacHex16(params.secret, parsed.gymId, parsed.epochStep)
  const actualBuf = Buffer.from(parsed.macHex16, 'hex')
  const expectedBuf = Buffer.from(expectedHex, 'hex')

  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return { ok: false, reason: 'INVALID_SIGNATURE' }
  }

  return { ok: true, gymId: parsed.gymId, epochStep: parsed.epochStep }
}

/**
 * Coarse Haversine distance (meters) used strictly for optional remote-scan rejection.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6_371_000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export const STATIC_QR_VERSION = 'p1'

/**
 * Computes a permanent, printable entrance QR token for a gym (`p1.<gymId>.<macHex16>`).
 * Safe to laminate at the desk when paired with the rotating 4-digit Daily PIN.
 */
export function signStaticEntranceQrToken(secret: string, gymId: string): string {
  const payload = `${STATIC_QR_VERSION}.${gymId}`
  const macHex16 = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex')
    .slice(0, 16)
  return `${STATIC_QR_VERSION}.${gymId}.${macHex16}`
}

export function verifyStaticEntranceQrToken(params: {
  token: string
  secret: string
  expectedGymId?: string
}): { ok: true; gymId: string } | { ok: false; reason: string } {
  const parts = params.token.trim().split('.')
  if (parts.length !== 3) return { ok: false, reason: 'INVALID_FORMAT' }
  const [version, gymId, macHex16] = parts
  if (version !== STATIC_QR_VERSION) return { ok: false, reason: 'INVALID_FORMAT' }
  if (!/^[0-9a-f-]{36}$/i.test(gymId)) return { ok: false, reason: 'INVALID_FORMAT' }
  if (!/^[0-9a-f]{16}$/i.test(macHex16)) return { ok: false, reason: 'INVALID_FORMAT' }
  if (params.expectedGymId && gymId !== params.expectedGymId) {
    return { ok: false, reason: 'GYM_MISMATCH' }
  }

  const expectedToken = signStaticEntranceQrToken(params.secret, gymId)
  const expectedHex = expectedToken.split('.')[2]
  const actualBuf = Buffer.from(macHex16.toLowerCase(), 'hex')
  const expectedBuf = Buffer.from(expectedHex, 'hex')
  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return { ok: false, reason: 'INVALID_SIGNATURE' }
  }
  return { ok: true, gymId }
}

/**
 * Deterministic 4-digit Daily PIN derived from gym secret + Asia/Manila date (YYYY-MM-DD).
 * Rotates automatically at midnight Manila time with zero extra database tables.
 */
export function computeDailyPin(
  secret: string,
  gymId: string,
  manilaDateYmd: string
): string {
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`daily-pin.${gymId}.${manilaDateYmd}`)
    .digest()
  const num = digest.readUInt32BE(0) % 10000
  return String(num).padStart(4, '0')
}

export function verifyDailyPin(params: {
  pin: string
  secret: string
  gymId: string
  manilaDateYmd: string
}): boolean {
  const normalized = params.pin.trim()
  if (!/^\d{4}$/.test(normalized)) return false
  const expected = computeDailyPin(params.secret, params.gymId, params.manilaDateYmd)
  const a = Buffer.from(normalized, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
