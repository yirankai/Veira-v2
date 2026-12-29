import { get, set } from 'idb-keyval'

const QUEUE_KEY = 'floorcheck_offline_checkins_v1'

export interface QueuedCheckIn {
  clientEventId: string
  membershipId: string
  memberName: string
  memberCode: string
  capturedAt: string
}

export function createClientEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export async function readOfflineQueue(): Promise<QueuedCheckIn[]> {
  if (typeof window === 'undefined') return []
  try {
    const list = await get<QueuedCheckIn[]>(QUEUE_KEY)
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export async function enqueueOfflineCheckIn(
  item: Omit<QueuedCheckIn, 'clientEventId' | 'capturedAt'> & {
    clientEventId?: string
    capturedAt?: string
  }
): Promise<QueuedCheckIn[]> {
  const queue = await readOfflineQueue()
  const entry: QueuedCheckIn = {
    clientEventId: item.clientEventId || createClientEventId(),
    membershipId: item.membershipId,
    memberName: item.memberName,
    memberCode: item.memberCode,
    capturedAt: item.capturedAt || new Date().toISOString(),
  }

  // Idempotent guard on clientEventId
  if (!queue.some((q) => q.clientEventId === entry.clientEventId)) {
    queue.push(entry)
    await set(QUEUE_KEY, queue)
  }
  return queue
}

export async function removeQueuedCheckIns(eventIds: string[]): Promise<QueuedCheckIn[]> {
  const idSet = new Set(eventIds)
  const queue = await readOfflineQueue()
  const remaining = queue.filter((q) => !idSet.has(q.clientEventId))
  await set(QUEUE_KEY, remaining)
  return remaining
}
