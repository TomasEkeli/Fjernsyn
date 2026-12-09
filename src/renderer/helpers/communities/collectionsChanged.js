/** Pure. Lets callers write only when a write would change something. */

/**
 * @param {unknown} stored
 * @param {readonly object[]} next
 * @returns {boolean}
 */
export function collectionsChanged(stored, next) {
  return JSON.stringify(Array.isArray(stored) ? stored : []) !== JSON.stringify(next)
}

/**
 * @param {unknown} stored
 * @param {Record<string, string[]>} next
 * @returns {boolean}
 */
export function collectionsHiddenChanged(stored, next) {
  // key order differs: `collectionsHiddenForMembers` writes in collection order
  const entries = map => JSON.stringify(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)))
  const isMap = typeof stored === 'object' && stored !== null && !Array.isArray(stored)

  return entries(isMap ? stored : {}) !== entries(next)
}
