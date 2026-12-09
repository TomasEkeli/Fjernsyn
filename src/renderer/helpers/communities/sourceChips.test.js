import { describe, expect, it } from 'vitest'

import { hiddenSourcesWith, neighbourSource, shownSourceIds, sourcePageLocation, sourcesByName } from './sourceChips'

const source = (_id, name = _id) => ({ _id, kind: 'lemmy', url: `https://x.y/c/${_id}`, name, followedAt: 0 })

describe('the sources shown on Communities', () => {
  const sources = [source('hackertube', 'HackerTube'), source('lemmy:a@x.y'), source('lemmy:b@x.y')]

  it('is every source followed while no chip is off', () => {
    expect([...shownSourceIds(sources, [])].sort()).toEqual(['hackertube', 'lemmy:a@x.y', 'lemmy:b@x.y'])
  })

  it('leaves out each source whose chip is off', () => {
    expect([...shownSourceIds(sources, ['lemmy:a@x.y', 'hackertube'])]).toEqual(['lemmy:b@x.y'])
  })

  it('shows a source followed after the chips were set, as nothing says it is off', () => {
    const later = [...sources, source('lemmy:new@x.y')]

    expect(shownSourceIds(later, ['lemmy:a@x.y']).has('lemmy:new@x.y')).toBe(true)
  })

  it('never shows a source not followed, whatever the chips say', () => {
    expect(shownSourceIds(sources, ['lemmy:gone@x.y']).has('lemmy:gone@x.y')).toBe(false)
  })

  it('is empty when every chip is off, or nothing is followed', () => {
    expect(shownSourceIds(sources, sources.map(each => each._id)).size).toBe(0)
    expect(shownSourceIds([], []).size).toBe(0)
  })

  it('takes a stored setting that is not a list as no chip off', () => {
    expect(shownSourceIds(sources, /** @type {any} */ (null)).size).toBe(3)
    expect(shownSourceIds(sources, /** @type {any} */ ('hackertube')).size).toBe(3)
  })
})

describe('turning a source\'s chip on or off', () => {
  it('adds the source to those off when turned off', () => {
    expect(hiddenSourcesWith(['a'], 'b', false)).toEqual(['a', 'b'])
  })

  it('takes it out of those off when turned on, and only it', () => {
    expect(hiddenSourcesWith(['a', 'b', 'c'], 'b', true)).toEqual(['a', 'c'])
  })

  it('is the list as it was when the chip is already so', () => {
    const hidden = ['a']

    expect(hiddenSourcesWith(hidden, 'a', false)).toBe(hidden)
    expect(hiddenSourcesWith(hidden, 'b', true)).toBe(hidden)
  })

  it('does not change the list it was given', () => {
    const hidden = Object.freeze(['a'])

    expect(hiddenSourcesWith(hidden, 'b', false)).toEqual(['a', 'b'])
    expect(hiddenSourcesWith(hidden, 'a', true)).toEqual([])
  })

  it('starts from no chip off for a stored setting that is not a list', () => {
    expect(hiddenSourcesWith(/** @type {any} */ (null), 'a', false)).toEqual(['a'])
  })
})

describe('sources by name, as the chips and the Sources page list them', () => {
  it('are by name, whatever the case', () => {
    const chips = sourcesByName([source('3', 'videos@lemmy.world'), source('1', 'HackerTube'), source('2', 'documentaries@lemmy.cafe')])

    expect(chips.map(chip => chip.name)).toEqual(['documentaries@lemmy.cafe', 'HackerTube', 'videos@lemmy.world'])
  })

  it('does not reorder the list it was given', () => {
    const sources = Object.freeze([source('b'), source('a')])

    expect(sourcesByName(sources).map(chip => chip._id)).toEqual(['a', 'b'])
  })

  it('takes anything with a name, as the Sources page\'s rows', () => {
    expect(sourcesByName([{ name: 'b', videoCount: 1 }, { name: 'A', videoCount: 2 }])).toEqual([{ name: 'A', videoCount: 2 }, { name: 'b', videoCount: 1 }])
  })
})

describe('the source a step away, as the keys on a source\'s page and the top bar both ask', () => {
  const sources = [source('3', 'videos@lemmy.world'), source('1', 'HackerTube'), source('2', 'documentaries@lemmy.cafe')]

  it('is the next by name, wrapping at the ends', () => {
    expect(neighbourSource(sources, '2', 1)?._id).toBe('1')
    expect(neighbourSource(sources, '3', 1)?._id).toBe('2')
    expect(neighbourSource(sources, '2', -1)?._id).toBe('3')
  })

  it('is nothing when there is nowhere else to go', () => {
    expect(neighbourSource([source('1', 'a')], '1', 1)).toBeUndefined()
  })

  it('goes to the source\'s page by route name, as the router is given it', () => {
    expect(sourcePageLocation('x')).toEqual({ name: 'communitySource', params: { sourceId: 'x' } })
  })
})
