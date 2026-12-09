import { describe, expect, it } from 'vitest'
import { activeStop, hiddenForStop, hiddenWithStop, readCollections, collectionsHiddenForMembers, collectionsWithout, neighbourStop, sourceStops, stopSources } from './sourceCollections'

const SOURCES = [{ _id: 'a', name: 'Alpha' }, { _id: 'b', name: 'Beta' }, { _id: 'c', name: 'Gamma' }]
const COLLECTIONS = [{ id: 's1', name: 'Music', sourceIds: ['a', 'b'] }]

describe('readCollections', () => {
  it('reads junk as no collections, and gives a valid list back intact, listing sources that are not followed', () => {
    for (const junk of [undefined, null, 'collections', 3, {}, [null, 'x', { name: 'No id' }]]) {
      expect(readCollections(junk)).toEqual([])
    }

    const collections = [COLLECTIONS[0], { id: 's2', name: 'Talks', sourceIds: ['gone'] }]
    expect(readCollections(collections)).toEqual(collections)
  })

  // Dropping it here would delete the reader's collection at the next write
  it('keeps a collection whose id the settings store could not hold as a field name', () => {
    const collections = [
      { id: 'a.b', name: 'Dot', sourceIds: ['a'] },
      { id: '$x', name: 'Dollar', sourceIds: [] },
    ]

    expect(readCollections(collections)).toEqual(collections)
  })
})

describe('sourceStops', () => {
  it('is all sources, then the collections in their order, then the ungrouped sources by name', () => {
    expect(sourceStops(SOURCES, COLLECTIONS).map(stop => [stop._id, stop.name])).toEqual([
      ['', 'all'],
      ['collection:s1', 'Music'],
      ['source:c', 'Gamma'],
    ])
  })

  it('gives a source in two collections no stop of its own', () => {
    const collections = [COLLECTIONS[0], { id: 's2', name: 'Talks', sourceIds: ['b'] }]
    expect(sourceStops(SOURCES, collections).map(stop => stop._id)).toEqual(['', 'collection:s1', 'collection:s2', 'source:c'])
  })

  it('ignores a collection naming a source that is not followed, and keeps the collection', () => {
    const collections = [{ id: 's1', name: 'Music', sourceIds: ['a', 'gone'] }]
    expect(sourceStops(SOURCES, collections).map(stop => stop._id)).toEqual(['', 'collection:s1', 'source:b', 'source:c'])
  })

  it('reads settings holding junk as no collections', () => {
    expect(sourceStops(SOURCES, null).map(stop => stop._id)).toEqual(['', 'source:a', 'source:b', 'source:c'])
  })
})

describe('activeStop', () => {
  it('is the stop the setting names', () => {
    expect(activeStop(sourceStops(SOURCES, COLLECTIONS), 'collection:s1').name).toBe('Music')
  })

  it('falls back to all sources when the setting names a collection or source that is gone', () => {
    expect(activeStop(sourceStops(SOURCES, COLLECTIONS), 'collection:deleted')._id).toBe('')
    expect(activeStop(sourceStops(SOURCES, COLLECTIONS), 'source:gone')._id).toBe('')
  })
})

describe('neighbourStop', () => {
  const neighbour = (stored, step, sources = SOURCES, collections = COLLECTIONS) => neighbourStop(sources, collections, stored, step)?._id

  it('steps the ring and wraps at both ends', () => {
    expect(neighbour('', 1)).toBe('collection:s1')
    expect(neighbour('collection:s1', 1)).toBe('source:c')
    expect(neighbour('source:c', 1)).toBe('')
    expect(neighbour('', -1)).toBe('source:c')
    expect(neighbour('source:c', -1)).toBe('collection:s1')
  })

  it('has nowhere to go on a ring of one stop', () => {
    expect(neighbour('', 1, [], [])).toBeUndefined()
    expect(neighbour('', -1, [], [])).toBeUndefined()
  })

  // The active stop is then All sources, as the wall shows it, so a step is from there
  it('steps from all sources when the setting names a stop that is gone', () => {
    expect(neighbour('collection:deleted', 1)).toBe('collection:s1')
    expect(neighbour('source:gone', -1)).toBe('source:c')
  })
})

describe('stopSources', () => {
  it('is every source under all sources, the followed members under a collection, and the one source under a source', () => {
    const stops = sourceStops(SOURCES, COLLECTIONS)
    expect(stopSources(stops[0], SOURCES, COLLECTIONS).map(source => source._id)).toEqual(['a', 'b', 'c'])
    expect(stopSources(stops[1], SOURCES, COLLECTIONS).map(source => source._id)).toEqual(['a', 'b'])
    expect(stopSources(stops[2], SOURCES, COLLECTIONS).map(source => source._id)).toEqual(['c'])
  })
})

describe('hiddenForStop and hiddenWithStop', () => {
  it('reads the all list under all sources and the collection\'s own list under a collection', () => {
    const stops = sourceStops(SOURCES, COLLECTIONS)
    expect(hiddenForStop(stops[0], ['a'], { s1: ['b'] })).toEqual(['a'])
    expect(hiddenForStop(stops[1], ['a'], { s1: ['b'] })).toEqual(['b'])
  })

  it('writes a pill under a collection without touching the all list or another collection', () => {
    const stops = sourceStops(SOURCES, [...COLLECTIONS, { id: 's2', name: 'Talks', sourceIds: ['a'] }])
    const written = hiddenWithStop(stops[1], ['c'], { s1: [], s2: ['a'] }, 'a', false)
    expect(written.sourcesHidden).toEqual(['c'])
    expect(written.collectionsHidden).toEqual({ s1: ['a'], s2: ['a'] })
  })

  it('reads a junk hidden map as empty', () => {
    expect(hiddenForStop(sourceStops(SOURCES, COLLECTIONS)[1], [], null)).toEqual([])
  })
})

describe('collectionsWithout and collectionsHiddenForMembers', () => {
  it('takes an unfollowed source out of every collection, keeping a collection left empty', () => {
    const collections = [{ id: 's1', name: 'Music', sourceIds: ['a'] }, { id: 's2', name: 'Talks', sourceIds: ['a', 'b'] }]
    expect(collectionsWithout(collections, 'a')).toEqual([
      { id: 's1', name: 'Music', sourceIds: [] },
      { id: 's2', name: 'Talks', sourceIds: ['b'] },
    ])
  })

  it('cuts each collection\'s hidden list to the members it still has, and drops entries of collections that are gone', () => {
    expect(collectionsHiddenForMembers({ s1: ['a', 'b'], old: ['a'] }, [{ id: 's1', name: 'Music', sourceIds: ['a'] }])).toEqual({ s1: ['a'] })
  })
})
