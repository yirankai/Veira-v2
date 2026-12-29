import { get, set } from 'idb-keyval'

const DEVICE_ID_KEY = 'floorcheck_device_id_v1'

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/**
 * Returns a persistent client device UUID mirrored across localStorage and IndexedDB.
 * Only ever called on the browser; server hashes it with SHA-256 into profiles.device_id_hash.
 */
export async function getOrCreateDeviceToken(): Promise<string> {
  if (typeof window === 'undefined') {
    throw new Error('getOrCreateDeviceToken must run in the browser')
  }

  let fromLs: string | null = null
  try {
    fromLs = window.localStorage.getItem(DEVICE_ID_KEY)
  } catch {
    // Ignore storage access errors in strict contexts
  }

  let fromIdb: string | undefined
  try {
    fromIdb = await get<string>(DEVICE_ID_KEY)
  } catch {
    // Ignore IDB errors
  }

  const token = fromLs || fromIdb || createUuid()

  if (!fromLs) {
    try {
      window.localStorage.setItem(DEVICE_ID_KEY, token)
    } catch {
      // ignore
    }
  }
  if (!fromIdb) {
    try {
      await set(DEVICE_ID_KEY, token)
    } catch {
      // ignore
    }
  }

  return token
}
