import { describe, expect, it } from 'vitest'
import { activeStop, hiddenForStop, hiddenWithStop, readSets, setsHiddenForMembers, setsWithout, sourceStops, stopSources } from './sourceSets'

const SOURCES = [{ _id: 'a', name: 'Alpha' }, { _id: 'b', name: 'Beta' }, { _id: 'c', name: 'Gamma' }]
const SETS = [{ id: 's1', name: 'Music', sourceIds: ['a', 'b'] }]

describe('readSets', () => {
  it('reads junk as no sets, and gives a valid list back intact, listing sources that are not followed', () => {
    for (const junk of [undefined, null, 'sets', 3, {}, [null, 'x', { name: 'No id' }]]) {
      expect(readSets(junk)).toEqual([])
    }

    const sets = [SETS[0], { id: 's2', name: 'Talks', sourceIds: ['gone'] }]
    expect(readSets(sets)).toEqual(sets)
  })

  it('leaves out a set whose id nedb could not store as a field name of the hidden lists', () => {
    const sets = [
      { id: 'a.b', name: 'Dot', sourceIds: [] },
      { id: '$x', name: 'Dollar', sourceIds: [] },
      { id: 'shipped:video', name: 'Kept', sourceIds: [] },
      { id: 'x$y', name: 'Kept too', sourceIds: [] },
    ]

    expect(readSets(sets).map(set => set.id)).toEqual(['shipped:video', 'x$y'])
  })
})

describe('sourceStops', () => {
  it('is all sources, then the sets in their order, then the ungrouped sources by name', () => {
    expect(sourceStops(SOURCES, SETS).map(stop => [stop._id, stop.name])).toEqual([
      ['', 'all'],
      ['set:s1', 'Music'],
      ['source:c', 'Gamma'],
    ])
  })

  it('gives a source in two sets no stop of its own', () => {
    const sets = [SETS[0], { id: 's2', name: 'Talks', sourceIds: ['b'] }]
    expect(sourceStops(SOURCES, sets).map(stop => stop._id)).toEqual(['', 'set:s1', 'set:s2', 'source:c'])
  })

  it('ignores a set naming a source that is not followed, and keeps the set', () => {
    const sets = [{ id: 's1', name: 'Music', sourceIds: ['a', 'gone'] }]
    expect(sourceStops(SOURCES, sets).map(stop => stop._id)).toEqual(['', 'set:s1', 'source:b', 'source:c'])
  })

  it('reads settings holding junk as no sets', () => {
    expect(sourceStops(SOURCES, null).map(stop => stop._id)).toEqual(['', 'source:a', 'source:b', 'source:c'])
  })
})

describe('activeStop', () => {
  it('is the stop the setting names', () => {
    expect(activeStop(sourceStops(SOURCES, SETS), 'set:s1').name).toBe('Music')
  })

  it('falls back to all sources when the setting names a set or source that is gone', () => {
    expect(activeStop(sourceStops(SOURCES, SETS), 'set:deleted')._id).toBe('')
    expect(activeStop(sourceStops(SOURCES, SETS), 'source:gone')._id).toBe('')
  })
})

describe('stopSources', () => {
  it('is every source under all sources, the followed members under a set, and the one source under a source', () => {
    const stops = sourceStops(SOURCES, SETS)
    expect(stopSources(stops[0], SOURCES, SETS).map(source => source._id)).toEqual(['a', 'b', 'c'])
    expect(stopSources(stops[1], SOURCES, SETS).map(source => source._id)).toEqual(['a', 'b'])
    expect(stopSources(stops[2], SOURCES, SETS).map(source => source._id)).toEqual(['c'])
  })
})

describe('hiddenForStop and hiddenWithStop', () => {
  it('reads the all list under all sources and the set\'s own list under a set', () => {
    const stops = sourceStops(SOURCES, SETS)
    expect(hiddenForStop(stops[0], ['a'], { s1: ['b'] })).toEqual(['a'])
    expect(hiddenForStop(stops[1], ['a'], { s1: ['b'] })).toEqual(['b'])
  })

  it('writes a pill under a set without touching the all list or another set', () => {
    const stops = sourceStops(SOURCES, [...SETS, { id: 's2', name: 'Talks', sourceIds: ['a'] }])
    const written = hiddenWithStop(stops[1], ['c'], { s1: [], s2: ['a'] }, 'a', false)
    expect(written.sourcesHidden).toEqual(['c'])
    expect(written.setsHidden).toEqual({ s1: ['a'], s2: ['a'] })
  })

  it('reads a junk hidden map as empty', () => {
    expect(hiddenForStop(sourceStops(SOURCES, SETS)[1], [], null)).toEqual([])
  })
})

describe('setsWithout and setsHiddenForMembers', () => {
  it('takes an unfollowed source out of every set, keeping a set left empty', () => {
    const sets = [{ id: 's1', name: 'Music', sourceIds: ['a'] }, { id: 's2', name: 'Talks', sourceIds: ['a', 'b'] }]
    expect(setsWithout(sets, 'a')).toEqual([
      { id: 's1', name: 'Music', sourceIds: [] },
      { id: 's2', name: 'Talks', sourceIds: ['b'] },
    ])
  })

  it('cuts each set\'s hidden list to the members it still has, and drops entries of sets that are gone', () => {
    expect(setsHiddenForMembers({ s1: ['a', 'b'], old: ['a'] }, [{ id: 's1', name: 'Music', sourceIds: ['a'] }])).toEqual({ s1: ['a'] })
  })
})
