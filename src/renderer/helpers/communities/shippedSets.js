/**
 * The shipped sets: the starter sources sorted into four sets, so that
 * Communities opens on a set and never on the long row of every starter as a
 * pill (`sourceSets.js`).
 *
 * Each set is made once per id: the `communitiesShippedSetsApplied` setting
 * lists the ids made (`openCommunities` in `store/modules/communities.js`), and
 * that list is all that is asked. A set the reader deleted, renamed or emptied
 * is therefore never made again or put back, while a set added to the list
 * later is made for an installation that has the others.
 *
 * Only sources the app shipped knowing about are in them. A source its owner
 * followed is in no shipped set, and so has a stop of its own in the ring until
 * its owner puts it in a set: nothing here guesses a category for a source the
 * app does not know. A set lists its members whether they are followed or not,
 * as the ring shows only those followed, so that following the starters and
 * making the sets can happen in either order.
 *
 * Members are URLs run through `recogniseSource`, as in `starterSet.js`, so a
 * source id is derived in one place and never spelled twice. The name of a set
 * is not here: the store gives each set its name, translated, when the set is
 * made (`applyShippedSets`), as the lint rule wants every message key written
 * out where it is used.
 */

import { recogniseSource } from './kinds/index.js'

/** @typedef {{ id: string, sourceIds: string[] }} ShippedSet */

/** The shipped sets, in ring order. Every starter source is in exactly one. */
export const SHIPPED_SETS = Object.freeze([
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
 * The shipped sets with their members as source ids
 *
 * @returns {ShippedSet[]}
 */
export function shippedSets() {
  return SHIPPED_SETS.map(({ id, urls }) => ({
    id,
    sourceIds: urls.map(url => recogniseSource(url, 0)?._id).filter(sourceId => sourceId != null),
  }))
}

/**
 * The ids a setting's value lists
 *
 * @param {unknown} applied the `communitiesShippedSetsApplied` setting as stored
 * @returns {Set<string>}
 */
function appliedIds(applied) {
  return new Set(Array.isArray(applied) ? applied.filter(id => typeof id === 'string') : [])
}

/**
 * The shipped sets not made yet. Whatever else the setting holds is no one's
 * set, and a value that is not a list says nothing was made.
 *
 * @param {unknown} applied the `communitiesShippedSetsApplied` setting as stored
 * @returns {ShippedSet[]}
 */
export function shippedSetsToApply(applied) {
  const done = appliedIds(applied)

  return shippedSets().filter(set => !done.has(set.id))
}

/**
 * The setting's value with every shipped set among those made, sorted, so that
 * two machines that merge it arrive at the same list. An id the setting holds
 * that is no shipped set's stays, as a later version of the app may ship it.
 *
 * @param {unknown} applied the `communitiesShippedSetsApplied` setting as stored
 * @returns {string[]}
 */
export function withShippedSetsApplied(applied) {
  return [...new Set([...appliedIds(applied), ...SHIPPED_SETS.map(set => set.id)])].sort()
}
