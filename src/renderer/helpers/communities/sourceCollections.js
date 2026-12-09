/**
 * The stops of the Communities switcher: what the wall is filtered by.
 *
 * The ring is All sources, then each collection in the order they are stored, then
 * each followed source that is in no collection, by name. The collections come first
 * because they are what a reader reaches for. The loose sources come last so
 * that a newly followed source, which is in no collection, still has a stop to be
 * seen on. A source in a collection has no stop of its own: it is reached through
 * the collection, and a ring with every source twice is a ring too long to zap.
 *
 * A stop is `{ _id, kind, name }` so that `neighbourProfile` can step the
 * ring unchanged, and its `_id` is exactly what the `communitiesActiveStop`
 * setting stores. The All stop's `name` is the message key `all`, which the
 * components translate: this module never does.
 *
 * Each collection keeps its own pill states (`communitiesCollectionsHidden`), as the All
 * stop keeps `communitiesSourcesHidden`, so a source switched off in one collection
 * stays on in another. The list arithmetic is `sourceChips.js`'s.
 *
 * A collection id is a random UUID or a `shipped:` name, never built from a collection's
 * name or a source's host: it is a field name in `communitiesCollectionsHidden`, and
 * nedb refuses one with a dot in it or a dollar sign first. A collection whose id
 * the settings store cannot hold so keeps working, but its pills do not
 * persist: the settings updater swallows the error, so a console line is all
 * there is to show for it. Only a hand edited file or a corrupted backup can
 * bring one, and `readCollections` keeps the collection all the same.
 *
 * Settings can hold anything, a restored backup included, so every value read
 * from them is checked before it is trusted.
 *
 * Pure: the settings are read and written by the caller.
 */

import { neighbourProfile } from '../profileZapping'
import { hiddenSourcesWith, sourcesByName } from './sourceChips'

/** @typedef {import('./shares').Source} Source */
/** @typedef {{ id: string, name: string, sourceIds: string[] }} SourceCollection */
/** @typedef {{ _id: string, kind: 'all' | 'collection' | 'source', name: string, collectionId?: string, sourceId?: string }} Stop */

export const ALL_STOP_ID = ''

const COLLECTION_PREFIX = 'collection:'
const SOURCE_PREFIX = 'source:'

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function stringList(value) {
  return Array.isArray(value) ? value.filter(item => typeof item === 'string') : []
}

/**
 * How a caller turns the stored `communitiesCollections` value into collections it can
 * trust, whatever a restored backup put there: anything that is not a collection is
 * left out, and so is any collection whose id an earlier one already took, since two
 * stops cannot share an `_id`. A collection is kept whatever its id: dropping one
 * here would delete it from the setting at the next write. A collection keeps every
 * source id it lists, followed or not.
 *
 * @param {unknown} collections the setting as stored
 * @returns {SourceCollection[]}
 */
export function readCollections(collections) {
  if (!Array.isArray(collections)) {
    return []
  }

  const seen = new Set()
  const valid = []

  for (const collection of collections) {
    if (!isRecord(collection) || typeof collection.id !== 'string' || collection.id === '' || seen.has(collection.id)) {
      continue
    }

    seen.add(collection.id)
    valid.push({
      id: collection.id,
      name: typeof collection.name === 'string' ? collection.name : '',
      sourceIds: stringList(collection.sourceIds),
    })
  }

  return valid
}

/**
 * The map of collection id to its switched off sources, as stored.
 *
 * @param {unknown} collectionsHidden
 * @returns {Record<string, string[]>}
 */
function hiddenMap(collectionsHidden) {
  if (!isRecord(collectionsHidden)) {
    return {}
  }

  return Object.fromEntries(Object.entries(collectionsHidden).map(([id, list]) => [id, stringList(list)]))
}

/**
 * @param {Record<string, string[]>} map
 * @param {string} collectionId
 * @returns {string[]}
 */
function hiddenOf(map, collectionId) {
  return Object.hasOwn(map, collectionId) ? map[collectionId] : []
}

/**
 * The ring of stops.
 *
 * @param {readonly Source[]} sources the sources followed
 * @param {unknown} collections the `communitiesCollections` setting as stored
 * @returns {Stop[]}
 */
export function sourceStops(sources, collections) {
  const valid = readCollections(collections)
  const inACollection = new Set(valid.flatMap(collection => collection.sourceIds))
  const loose = sourcesByName(sources.filter(source => !inACollection.has(source._id)))

  return [
    { _id: ALL_STOP_ID, kind: 'all', name: 'all' },
    ...valid.map(collection => ({ _id: `${COLLECTION_PREFIX}${collection.id}`, kind: 'collection', name: collection.name, collectionId: collection.id })),
    ...loose.map(source => ({ _id: `${SOURCE_PREFIX}${source._id}`, kind: 'source', name: source.name, sourceId: source._id })),
  ]
}

/**
 * The stop the setting names, or the All stop when it names nothing in the
 * ring: a collection deleted, a source unfollowed or put into a collection since.
 *
 * @param {readonly Stop[]} stops
 * @param {unknown} stored the `communitiesActiveStop` setting as stored
 * @returns {Stop}
 */
export function activeStop(stops, stored) {
  return stops.find(stop => stop._id === stored) ?? stops[0]
}

/**
 * The stop a step away from the active one on the ring, wrapping at the ends. The
 * one answer to which stop is next, for the keys on Communities and for the top
 * bar's switcher, so that the two cannot differ. A setting that names nothing in
 * the ring is the All stop, as `activeStop` has it.
 *
 * @param {readonly Source[]} sources the sources followed
 * @param {unknown} collections the `communitiesCollections` setting as stored
 * @param {unknown} stored the `communitiesActiveStop` setting as stored
 * @param {1 | -1} step
 * @returns {Stop | undefined} undefined when there is nowhere else to go
 */
export function neighbourStop(sources, collections, stored, step) {
  const stops = sourceStops(sources, collections)

  return neighbourProfile(stops, activeStop(stops, stored)._id, step)
}

/**
 * The followed sources a stop covers, in the order given.
 *
 * @param {Stop} stop
 * @param {readonly Source[]} sources the sources followed
 * @param {unknown} collections the `communitiesCollections` setting as stored
 * @returns {Source[]}
 */
export function stopSources(stop, sources, collections) {
  if (stop.kind === 'collection') {
    const members = new Set(readCollections(collections).find(collection => collection.id === stop.collectionId)?.sourceIds)

    return sources.filter(source => members.has(source._id))
  }

  if (stop.kind === 'source') {
    return sources.filter(source => source._id === stop.sourceId)
  }

  return [...sources]
}

/**
 * The sources switched off under a stop. A source stop has no pills, so none
 * are off.
 *
 * @param {Stop} stop
 * @param {unknown} sourcesHidden the `communitiesSourcesHidden` setting as stored
 * @param {unknown} collectionsHidden the `communitiesCollectionsHidden` setting as stored
 * @returns {readonly string[]}
 */
export function hiddenForStop(stop, sourcesHidden, collectionsHidden) {
  if (stop.kind === 'collection') {
    return hiddenOf(hiddenMap(collectionsHidden), stop.collectionId)
  }

  return stop.kind === 'all' ? stringList(sourcesHidden) : []
}

/**
 * Both hidden settings once a pill is turned on or off under a stop. Only the
 * list of that stop changes, and a source stop has no pills, so changes none.
 *
 * @param {Stop} stop
 * @param {unknown} sourcesHidden
 * @param {unknown} collectionsHidden
 * @param {string} sourceId
 * @param {boolean} shown
 * @returns {{ sourcesHidden: readonly string[], collectionsHidden: Record<string, string[]> }}
 */
export function hiddenWithStop(stop, sourcesHidden, collectionsHidden, sourceId, shown) {
  const sourcesList = stringList(sourcesHidden)
  const collectionsMap = hiddenMap(collectionsHidden)

  if (stop.kind === 'collection') {
    return {
      sourcesHidden: sourcesList,
      collectionsHidden: { ...collectionsMap, [stop.collectionId]: [...hiddenSourcesWith(hiddenOf(collectionsMap, stop.collectionId), sourceId, shown)] },
    }
  }

  if (stop.kind === 'all') {
    return { sourcesHidden: hiddenSourcesWith(sourcesList, sourceId, shown), collectionsHidden: collectionsMap }
  }

  return { sourcesHidden: sourcesList, collectionsHidden: collectionsMap }
}

/**
 * The collections once a source is unfollowed: it leaves every one. A collection left empty
 * stays, so that it can be edited or deleted.
 *
 * @param {unknown} collections the `communitiesCollections` setting as stored
 * @param {string} sourceId
 * @returns {SourceCollection[]}
 */
export function collectionsWithout(collections, sourceId) {
  return readCollections(collections).map(collection => ({ ...collection, sourceIds: collection.sourceIds.filter(id => id !== sourceId) }))
}

/**
 * Every collection's switched off list cut to the members the collection still has, so that
 * no collection keeps an off state for a source it no longer lists. The entry of a
 * collection that is gone is dropped.
 *
 * @param {unknown} collectionsHidden the `communitiesCollectionsHidden` setting as stored
 * @param {unknown} collections the `communitiesCollections` setting as stored
 * @returns {Record<string, string[]>}
 */
export function collectionsHiddenForMembers(collectionsHidden, collections) {
  const map = hiddenMap(collectionsHidden)

  return Object.fromEntries(
    readCollections(collections)
      .filter(collection => Object.hasOwn(map, collection.id))
      .map(collection => [collection.id, map[collection.id].filter(id => collection.sourceIds.includes(id))])
  )
}
