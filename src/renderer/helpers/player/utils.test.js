import { describe, expect, it } from 'vitest'

import { mainAudioVariants } from './utils.js'

/**
 * @param {string[] | null} audioRoles
 * @param {number} height
 */
const variant = (audioRoles, height) => ({ audioRoles, height })

describe('mainAudioVariants', () => {
  it('takes the variants marked main', () => {
    const main = variant(['main'], 1080)
    const commentary = variant(['alternate'], 1080)

    expect(mainAudioVariants([main, commentary])).toEqual([main])
  })

  it('keeps every variant where the roles are null, as a PeerTube HLS has them', () => {
    const variants = [variant(null, 720), variant(null, 360), variant(null, 144)]

    expect(mainAudioVariants(variants)).toEqual(variants)
  })

  it('keeps every variant where the roles name none of them main', () => {
    const variants = [variant([], 720), variant(['alternate'], 360)]

    expect(mainAudioVariants(variants)).toEqual(variants)
  })

  it('keeps every variant where there is no audioRoles at all', () => {
    const variants = [{ height: 720 }, { height: 360 }]

    expect(mainAudioVariants(variants)).toEqual(variants)
  })

  it('answers an empty list with an empty list', () => {
    expect(mainAudioVariants([])).toEqual([])
  })
})
