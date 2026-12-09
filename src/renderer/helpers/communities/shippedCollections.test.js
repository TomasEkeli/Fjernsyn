import { describe, expect, it } from 'vitest'

import { shippedCollections, shippedCollectionsToApply, withShippedCollectionsApplied } from './shippedCollections'
import { STARTER_SOURCE_IDS } from './starterSet'

describe('the shipped collections', () => {
  it('derives each collection\'s source ids from its urls', () => {
    expect(shippedCollections().find(collection => collection.id === 'shipped:tech').sourceIds).toEqual(['hackertube', 'lemmy:talks@programming.dev'])
  })

  it('covers every starter source exactly once', () => {
    const members = shippedCollections().flatMap(collection => collection.sourceIds)

    expect(new Set(members).size).toBe(members.length)
    expect(members.toSorted()).toEqual([...STARTER_SOURCE_IDS].toSorted())
  })

  it('offers only the collections not applied yet, and marks every one applied', () => {
    expect(shippedCollectionsToApply(['shipped:video']).map(collection => collection.id)).toEqual(['shipped:music', 'shipped:documentaries', 'shipped:tech'])
    expect(withShippedCollectionsApplied(['shipped:video'])).toHaveLength(4)
  })

  it('reads a junk setting as nothing applied', () => {
    expect(shippedCollectionsToApply(null)).toHaveLength(4)
  })
})
