/**
 * Stops of the Communities switcher: All, each collection, then each followed source in no collection.
 * A stop's `_id` is what `communitiesActiveStop` stores. Pure: the caller reads and writes settings.
 *
 * Collection ids must never contain a dot or start with a dollar sign: they are field names in
 * `communitiesCollectionsHidden` and nedb refuses those. The settings updater swallows the error,
 * so the pills just stop persisting.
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
 * Keeps a collection whatever its id, or the next write would delete it from the setting.
 *
 * @param {unknown} collections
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
 * @param {readonly Source[]} sources
 * @param {unknown} collections
 * @returns {Stop[]}
 */
export function sourceStops(sources, collections) {
  const valid = readCollections(collections)
  const inACollection = new Set(valid.flatMap(collection => collection.sourceIds))
  const loose = sourcesByName(sources.filter(source => !inACollection.has(source._id)))

  return [
    { _id: ALL_STOP_ID, kind: 'all', name: 'all' }, // a message key, translated by the components
    ...valid.map(collection => ({ _id: `${COLLECTION_PREFIX}${collection.id}`, kind: 'collection', name: collection.name, collectionId: collection.id })),
    ...loose.map(source => ({ _id: `${SOURCE_PREFIX}${source._id}`, kind: 'source', name: source.name, sourceId: source._id })),
  ]
}

/**
 * @param {readonly Stop[]} stops
 * @param {unknown} stored
 * @returns {Stop}
 */
export function activeStop(stops, stored) {
  return stops.find(stop => stop._id === stored) ?? stops[0]
}

/**
 * Shared by the Communities keys and the top bar switcher, so they cannot differ.
 *
 * @param {readonly Source[]} sources
 * @param {unknown} collections
 * @param {unknown} stored
 * @param {1 | -1} step
 * @returns {Stop | undefined} undefined when there is nowhere else to go
 */
export function neighbourStop(sources, collections, stored, step) {
  const stops = sourceStops(sources, collections)

  return neighbourProfile(stops, activeStop(stops, stored)._id, step)
}

/**
 * @param {Stop} stop
 * @param {readonly Source[]} sources
 * @param {unknown} collections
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
 * @param {Stop} stop
 * @param {unknown} sourcesHidden
 * @param {unknown} collectionsHidden
 * @returns {readonly string[]}
 */
export function hiddenForStop(stop, sourcesHidden, collectionsHidden) {
  if (stop.kind === 'collection') {
    return hiddenOf(hiddenMap(collectionsHidden), stop.collectionId)
  }

  return stop.kind === 'all' ? stringList(sourcesHidden) : []
}

/**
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
 * @param {unknown} collections
 * @param {string} sourceId
 * @returns {SourceCollection[]}
 */
export function collectionsWithout(collections, sourceId) {
  return readCollections(collections).map(collection => ({ ...collection, sourceIds: collection.sourceIds.filter(id => id !== sourceId) }))
}

/**
 * @param {unknown} collectionsHidden
 * @param {unknown} collections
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
