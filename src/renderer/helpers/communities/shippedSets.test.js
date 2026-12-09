import { describe, expect, it } from 'vitest'

import { shippedSets, shippedSetsToApply, withShippedSetsApplied } from './shippedSets'
import { STARTER_SOURCE_IDS } from './starterSet'

describe('the shipped sets', () => {
  it('derives each set\'s source ids from its urls', () => {
    expect(shippedSets().find(set => set.id === 'shipped:tech').sourceIds).toEqual(['hackertube', 'lemmy:talks@programming.dev'])
  })

  it('covers every starter source exactly once', () => {
    const members = shippedSets().flatMap(set => set.sourceIds)

    expect(new Set(members).size).toBe(members.length)
    expect(members.toSorted()).toEqual([...STARTER_SOURCE_IDS].toSorted())
  })

  it('offers only the sets not applied yet, and marks every one applied', () => {
    expect(shippedSetsToApply(['shipped:video']).map(set => set.id)).toEqual(['shipped:music', 'shipped:documentaries', 'shipped:tech'])
    expect(withShippedSetsApplied(['shipped:video'])).toHaveLength(4)
  })

  it('reads a junk setting as nothing applied', () => {
    expect(shippedSetsToApply(null)).toHaveLength(4)
  })
})
