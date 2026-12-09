/**
 * The stops of the Communities switcher: what the wall is filtered by.
 *
 * The ring is All sources, then each set in the order they are stored, then
 * each followed source that is in no set, by name. The sets come first
 * because they are what a reader reaches for. The loose sources come last so
 * that a newly followed source, which is in no set, still has a stop to be
 * seen on. A source in a set has no stop of its own: it is reached through
 * the set, and a ring with every source twice is a ring too long to zap.
 *
 * A stop is `{ _id, kind, name }` so that `neighbourProfile` can step the
 * ring unchanged, and its `_id` is exactly what the `communitiesActiveStop`
 * setting stores. The All stop's `name` is the message key `all`, which the
 * components translate: this module never does.
 *
 * Each set keeps its own pill states (`communitiesSetsHidden`), as the All
 * stop keeps `communitiesSourcesHidden`, so a source switched off in one set
 * stays on in another. The list arithmetic is `sourceChips.js`'s.
 *
 * A set id is a random UUID or a `shipped:` name, never built from a set's
 * name or a source's host: it is a field name in `communitiesSetsHidden`, and
 * nedb refuses one with a dot in it or a dollar sign first. A set whose id
 * the settings store cannot hold so keeps working, but its pills do not
 * persist: the settings updater swallows the error, so a console line is all
 * there is to show for it. Only a hand edited file or a corrupted backup can
 * bring one, and `readSets` keeps the set all the same.
 *
 * Settings can hold anything, a restored backup included, so every value read
 * from them is checked before it is trusted.
 *
 * Pure: the settings are read and written by the caller.
 */

import { hiddenSourcesWith, sourcesByName } from './sourceChips'

/** @typedef {import('./shares').Source} Source */
/** @typedef {{ id: string, name: string, sourceIds: string[] }} SourceSet */
/** @typedef {{ _id: string, kind: 'all' | 'set' | 'source', name: string, setId?: string, sourceId?: string }} Stop */

export const ALL_STOP_ID = ''

const SET_PREFIX = 'set:'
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
 * How a caller turns the stored `communitiesSets` value into sets it can
 * trust, whatever a restored backup put there: anything that is not a set is
 * left out, and so is any set whose id an earlier one already took, since two
 * stops cannot share an `_id`. A set is kept whatever its id: dropping one
 * here would delete it from the setting at the next write. A set keeps every
 * source id it lists, followed or not.
 *
 * @param {unknown} sets the setting as stored
 * @returns {SourceSet[]}
 */
export function readSets(sets) {
  if (!Array.isArray(sets)) {
    return []
  }

  const seen = new Set()
  const valid = []

  for (const set of sets) {
    if (!isRecord(set) || typeof set.id !== 'string' || set.id === '' || seen.has(set.id)) {
      continue
    }

    seen.add(set.id)
    valid.push({
      id: set.id,
      name: typeof set.name === 'string' ? set.name : '',
      sourceIds: stringList(set.sourceIds),
    })
  }

  return valid
}

/**
 * The map of set id to its switched off sources, as stored.
 *
 * @param {unknown} setsHidden
 * @returns {Record<string, string[]>}
 */
function hiddenMap(setsHidden) {
  if (!isRecord(setsHidden)) {
    return {}
  }

  return Object.fromEntries(Object.entries(setsHidden).map(([id, list]) => [id, stringList(list)]))
}

/**
 * @param {Record<string, string[]>} map
 * @param {string} setId
 * @returns {string[]}
 */
function hiddenOf(map, setId) {
  return Object.hasOwn(map, setId) ? map[setId] : []
}

/**
 * The ring of stops.
 *
 * @param {readonly Source[]} sources the sources followed
 * @param {unknown} sets the `communitiesSets` setting as stored
 * @returns {Stop[]}
 */
export function sourceStops(sources, sets) {
  const valid = readSets(sets)
  const inASet = new Set(valid.flatMap(set => set.sourceIds))
  const loose = sourcesByName(sources.filter(source => !inASet.has(source._id)))

  return [
    { _id: ALL_STOP_ID, kind: 'all', name: 'all' },
    ...valid.map(set => ({ _id: `${SET_PREFIX}${set.id}`, kind: 'set', name: set.name, setId: set.id })),
    ...loose.map(source => ({ _id: `${SOURCE_PREFIX}${source._id}`, kind: 'source', name: source.name, sourceId: source._id })),
  ]
}

/**
 * The stop the setting names, or the All stop when it names nothing in the
 * ring: a set deleted, a source unfollowed or put into a set since.
 *
 * @param {readonly Stop[]} stops
 * @param {unknown} stored the `communitiesActiveStop` setting as stored
 * @returns {Stop}
 */
export function activeStop(stops, stored) {
  return stops.find(stop => stop._id === stored) ?? stops[0]
}

/**
 * The followed sources a stop covers, in the order given.
 *
 * @param {Stop} stop
 * @param {readonly Source[]} sources the sources followed
 * @param {unknown} sets the `communitiesSets` setting as stored
 * @returns {Source[]}
 */
export function stopSources(stop, sources, sets) {
  if (stop.kind === 'set') {
    const members = new Set(readSets(sets).find(set => set.id === stop.setId)?.sourceIds)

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
 * @param {unknown} setsHidden the `communitiesSetsHidden` setting as stored
 * @returns {readonly string[]}
 */
export function hiddenForStop(stop, sourcesHidden, setsHidden) {
  if (stop.kind === 'set') {
    return hiddenOf(hiddenMap(setsHidden), stop.setId)
  }

  return stop.kind === 'all' ? stringList(sourcesHidden) : []
}

/**
 * Both hidden settings once a pill is turned on or off under a stop. Only the
 * list of that stop changes, and a source stop has no pills, so changes none.
 *
 * @param {Stop} stop
 * @param {unknown} sourcesHidden
 * @param {unknown} setsHidden
 * @param {string} sourceId
 * @param {boolean} shown
 * @returns {{ sourcesHidden: readonly string[], setsHidden: Record<string, string[]> }}
 */
export function hiddenWithStop(stop, sourcesHidden, setsHidden, sourceId, shown) {
  const sourcesList = stringList(sourcesHidden)
  const setsMap = hiddenMap(setsHidden)

  if (stop.kind === 'set') {
    return {
      sourcesHidden: sourcesList,
      setsHidden: { ...setsMap, [stop.setId]: [...hiddenSourcesWith(hiddenOf(setsMap, stop.setId), sourceId, shown)] },
    }
  }

  if (stop.kind === 'all') {
    return { sourcesHidden: hiddenSourcesWith(sourcesList, sourceId, shown), setsHidden: setsMap }
  }

  return { sourcesHidden: sourcesList, setsHidden: setsMap }
}

/**
 * The sets once a source is unfollowed: it leaves every one. A set left empty
 * stays, so that it can be edited or deleted.
 *
 * @param {unknown} sets the `communitiesSets` setting as stored
 * @param {string} sourceId
 * @returns {SourceSet[]}
 */
export function setsWithout(sets, sourceId) {
  return readSets(sets).map(set => ({ ...set, sourceIds: set.sourceIds.filter(id => id !== sourceId) }))
}

/**
 * Every set's switched off list cut to the members the set still has, so that
 * no set keeps an off state for a source it no longer lists. The entry of a
 * set that is gone is dropped.
 *
 * @param {unknown} setsHidden the `communitiesSetsHidden` setting as stored
 * @param {unknown} sets the `communitiesSets` setting as stored
 * @returns {Record<string, string[]>}
 */
export function setsHiddenForMembers(setsHidden, sets) {
  const map = hiddenMap(setsHidden)

  return Object.fromEntries(
    readSets(sets)
      .filter(set => Object.hasOwn(map, set.id))
      .map(set => [set.id, map[set.id].filter(id => set.sourceIds.includes(id))])
  )
}
