/**
 * The shipped collections: the starter sources sorted into four collections, so that
 * Communities opens on a collection and never on the long row of every starter as a
 * pill (`sourceCollections.js`).
 *
 * Each collection is made once per id: the `communitiesShippedCollectionsApplied` setting
 * lists the ids made (`openCommunities` in `store/modules/communities.js`), and
 * that list is all that is asked. A collection the reader deleted, renamed or emptied
 * is therefore never made again or put back, while a collection added to the list
 * later is made for an installation that has the others.
 *
 * Only sources the app shipped knowing about are in them. A source its owner
 * followed is in no shipped collection, and so has a stop of its own in the ring until
 * its owner puts it in a collection: nothing here guesses a category for a source the
 * app does not know. A collection lists its members whether they are followed or not,
 * as the ring shows only those followed, so that following the starters and
 * making the collections can happen in either order.
 *
 * Members are URLs run through `recogniseSource`, as in `starterSet.js`, so a
 * source id is derived in one place and never spelled twice. The name of a collection
 * is not here: the store gives each collection its name, translated, when the collection is
 * made (`applyShippedCollections`), as the lint rule wants every message key written
 * out where it is used.
 */

import { recogniseSource } from './kinds/index.js'

/** @typedef {{ id: string, sourceIds: string[] }} ShippedCollection */

/** The shipped collections, in ring order. Every starter source is in exactly one. */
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
 * The shipped collections with their members as source ids
 *
 * @returns {ShippedCollection[]}
 */
export function shippedCollections() {
  return SHIPPED_COLLECTIONS.map(({ id, urls }) => ({
    id,
    sourceIds: urls.map(url => recogniseSource(url, 0)?._id).filter(sourceId => sourceId != null),
  }))
}

/**
 * The ids a setting's value lists
 *
 * @param {unknown} applied the `communitiesShippedCollectionsApplied` setting as stored
 * @returns {Set<string>}
 */
function appliedIds(applied) {
  return new Set(Array.isArray(applied) ? applied.filter(id => typeof id === 'string') : [])
}

/**
 * The shipped collections not made yet. Whatever else the setting holds is no one's
 * collection, and a value that is not a list says nothing was made.
 *
 * @param {unknown} applied the `communitiesShippedCollectionsApplied` setting as stored
 * @returns {ShippedCollection[]}
 */
export function shippedCollectionsToApply(applied) {
  const done = appliedIds(applied)

  return shippedCollections().filter(collection => !done.has(collection.id))
}

/**
 * The setting's value with every shipped collection among those made, sorted, so that
 * two machines that merge it arrive at the same list. An id the setting holds
 * that is no shipped collection's stays, as a later version of the app may ship it.
 *
 * @param {unknown} applied the `communitiesShippedCollectionsApplied` setting as stored
 * @returns {string[]}
 */
export function withShippedCollectionsApplied(applied) {
  return [...new Set([...appliedIds(applied), ...SHIPPED_COLLECTIONS.map(collection => collection.id)])].sort()
}
