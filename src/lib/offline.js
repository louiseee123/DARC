// ============================================================
// Offline queue for DARC checklist marks.
//
// If a save fails because the connection dropped, the payload is
// kept in localStorage and replayed automatically when the browser
// comes back online (or when the page regains focus).
// ============================================================

const KEY = 'cdrrmo.darc.queue.v1'
const listeners = new Set()

function read() {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function write(items) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch {
    /* storage full or blocked — nothing else we can do */
  }
  listeners.forEach((fn) => fn(items.length))
}

export function subscribeQueue(fn) {
  listeners.add(fn)
  fn(read().length)
  return () => listeners.delete(fn)
}

export function queueLength() {
  return read().length
}

export function peekQueue() {
  return read()
}

/** True when a failure looks like connectivity rather than a real rejection. */
export function isNetworkError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const msg = String(err?.message || err || '')
  return /failed to fetch|networkerror|network error|load failed|fetch failed|timeout|offline/i.test(msg)
}

/**
 * Queue a save. Repeating the same personnel+date replaces the earlier
 * entry, so a user who corrects a status offline only syncs the final one.
 */
export function queueSave(payload) {
  const items = read()
  const key = `${payload.person?.id}|${payload.date}`
  const filtered = items.filter((i) => `${i.person?.id}|${i.date}` !== key)
  filtered.push({ ...payload, queuedAt: new Date().toISOString() })
  write(filtered)
  return filtered.length
}

/**
 * Replay everything in order. `handler` performs one save and should throw
 * on failure. Stops at the first non-network error so a genuinely invalid
 * record doesn't block the rest — it's dropped with a reason instead.
 */
export async function flushQueue(handler) {
  const items = read()
  if (items.length === 0) return { synced: 0, failed: 0 }

  let synced = 0
  let failed = 0
  const remaining = []

  for (const item of items) {
    try {
      await handler(item)
      synced += 1
    } catch (err) {
      if (isNetworkError(err)) {
        remaining.push(item) // still offline — keep it for next time
        failed += 1
      } else {
        failed += 1 // rejected by the server; drop it rather than loop forever
      }
    }
  }

  write(remaining)
  return { synced, failed }
}
