import { z } from 'zod'

export const PRIVACY_VERSION = '2026-01'

export const completeOnboardingSchema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name').max(80),
  nickname: z.string().trim().max(40).optional().nullable(),
  phone: z.string().trim().max(24).optional().nullable(),
  avatarPath: z.string().trim().max(255).optional().nullable(),
  deviceToken: z.string().uuid('Invalid device token'),
  privacyAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Privacy consent (R.A. 10173) is required' }),
  }),
  privacyVersion: z.string().trim().min(1).default(PRIVACY_VERSION),
})

export const issueDeskQrSchema = z.object({
  gymSlug: z.string().trim().min(1).max(80),
})

export const scanCheckInSchema = z.object({
  qrToken: z.string().trim().min(10, 'Invalid QR token'),
  dailyPin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter the 4-digit Daily PIN posted at the counter')
    .optional(),
  deviceToken: z.string().uuid('Missing device identifier'),
  clientEventId: z.string().uuid().optional(),
  approxLat: z.number().min(-90).max(90).optional().nullable(),
  approxLng: z.number().min(-180).max(180).optional().nullable(),
  workoutFocus: z.enum(['upper', 'lower', 'cardio', 'full_body']).optional().nullable(),
})

export const staffManualCheckInSchema = z.object({
  membershipId: z.string().uuid(),
  clientEventId: z.string().uuid(),
  capturedAt: z.string().datetime().optional(),
  source: z.enum(['staff_manual', 'offline_sync']).default('staff_manual'),
})

export const extendOrCheckoutSchema = z.object({
  checkinId: z.string().uuid(),
  action: z.enum(['extend', 'checkout']),
})

export const pingMemberSchema = z.object({
  checkinId: z.string().uuid(),
  customMessage: z.string().trim().max(280).optional(),
})

export const submitPaymentProofSchema = z.object({
  amountPhp: z.number().positive('Amount must be greater than zero').max(100_000),
  monthsCovered: z.number().int().min(1).max(24).default(1),
  method: z.enum(['gcash', 'maya', 'bank', 'cash']),
  rawRef: z.string().trim().max(80).optional().nullable(),
  proofPath: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
})

export const logCashPaymentSchema = z.object({
  membershipId: z.string().uuid(),
  amountPhp: z.number().positive().max(100_000),
  monthsCovered: z.number().int().min(1).max(24).default(1),
  notes: z.string().trim().max(300).optional().nullable(),
  autoVerify: z.boolean().optional().default(false),
})

export const verifyPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  decision: z.enum(['verify', 'reject']),
  reason: z.string().trim().max(250).optional().nullable(),
})

export const approveDeviceResetSchema = z.object({
  membershipId: z.string().uuid(),
})

export const updateMemberSchema = z.object({
  membershipId: z.string().uuid(),
  status: z.enum(['active', 'frozen', 'archived']).optional(),
  planName: z.string().trim().min(1).max(60).optional(),
  monthlyAmountPhp: z.number().min(0).max(50_000).optional(),
  role: z.enum(['owner', 'staff', 'member']).optional(),
})

export const updateGymSettingsSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  address: z.string().trim().max(200).optional(),
  graceDays: z.number().int().min(0).max(14),
  floorExpiryMinutes: z.number().int().min(30).max(480),
  defaultMonthlyPhp: z.number().positive().max(50_000),
  gcashAccountName: z.string().trim().max(100).optional().nullable(),
  gcashNumber: z.string().trim().max(40).optional().nullable(),
  gcashQrPath: z.string().trim().max(255).optional().nullable(),
})

export const savePushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(10),
    auth: z.string().min(6),
  }),
  userAgent: z.string().max(400).optional(),
})

export const deletePushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
})
