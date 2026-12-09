/**
 * Groups of the starter sources. Not the starter set (`starterSet.js`), which decides what is followed.
 * Each id is made once (`communitiesShippedCollectionsApplied`), so a deleted collection stays deleted.
 * Names come from the store, as the lint rule wants message keys written out where used.
 */

import { recogniseSource } from './kinds/index.js'

/** @typedef {{ id: string, sourceIds: string[] }} ShippedCollection */

export const SHIPPED_COLLECTIONS = Object.freeze([
  {
    id: 'shipped:video',
    urls: Object.freeze([
      'https://lemmy.cafe/c/mealtimevideos',
      'https://lemmy.world/c/videos',
      'https://sopuli.xyz/c/videos',
      'https://lemmy.world/c/peertube',
      'https://sh.itjust.works/c/youtubeclassics',
      'https://lemmy.blahaj.zone/c/trailers',
    ]),
  },
  {
    id: 'shipped:music',
    urls: Object.freeze([
      'https://lemmy.world/c/70smusic',
      'https://lemmy.world/c/80smusic',
      'https://lemmy.ca/c/electronicmusic',
      'https://lemmy.world/c/vgmusic',
      'https://lemmy.world/c/melodicdeathmetal',
      'https://lemmy.world/c/metal',
      'https://lemmy.world/c/music',
      'https://sh.itjust.works/c/AnimatedMusicVideos',
    ]),
  },
  {
    id: 'shipped:documentaries',
    urls: Object.freeze([
      'https://lemmy.cafe/c/documentaries',
      'https://lemmy.world/c/videoessays',
      'https://lemmy.zip/c/industrialvideos',
    ]),
  },
  {
    id: 'shipped:tech',
    urls: Object.freeze([
      'https://hackertube.org',
      'https://programming.dev/c/talks',
    ]),
  },
])

/**
 * @returns {ShippedCollection[]}
 */
export function shippedCollections() {
  return SHIPPED_COLLECTIONS.map(({ id, urls }) => ({
    id,
    sourceIds: urls.map(url => recogniseSource(url, 0)?._id).filter(sourceId => sourceId != null),
  }))
}

/**
 * @param {unknown} applied
 * @returns {Set<string>}
 */
function appliedIds(applied) {
  return new Set(Array.isArray(applied) ? applied.filter(id => typeof id === 'string') : [])
}

/**
 * @param {unknown} applied
 * @returns {ShippedCollection[]}
 */
export function shippedCollectionsToApply(applied) {
  const done = appliedIds(applied)

  return shippedCollections().filter(collection => !done.has(collection.id))
}

/**
 * Sorted so that two machines merging it arrive at the same list. Unknown ids stay: a later version may ship them.
 *
 * @param {unknown} applied
 * @returns {string[]}
 */
export function withShippedCollectionsApplied(applied) {
  return [...new Set([...appliedIds(applied), ...SHIPPED_COLLECTIONS.map(collection => collection.id)])].sort()
}
