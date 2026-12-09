/**
 * Whether a write to the collections settings would change anything, so that the
 * Sources page and the unfollow action write only when it would.
 *
 * Settings can hold anything, a restored backup included, so what is stored
 * is read as the empty value when it is not the shape of one. The hidden map
 * is compared without regard to the order of its keys, as
 * `collectionsHiddenForMembers` writes them in the order of the collections.
 *
 * Pure.
 */

/**
 * @param {unknown} stored the `communitiesCollections` setting as stored
 * @param {readonly object[]} next the collections to write
 * @returns {boolean}
 */
export function collectionsChanged(stored, next) {
  return JSON.stringify(Array.isArray(stored) ? stored : []) !== JSON.stringify(next)
}

/**
 * @param {unknown} stored the `communitiesCollectionsHidden` setting as stored
 * @param {Record<string, string[]>} next the map to write
 * @returns {boolean}
 */
export function collectionsHiddenChanged(stored, next) {
  const entries = map => JSON.stringify(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)))
  const isMap = typeof stored === 'object' && stored !== null && !Array.isArray(stored)

  return entries(isMap ? stored : {}) !== entries(next)
}
