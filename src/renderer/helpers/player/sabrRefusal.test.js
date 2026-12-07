import { describe, expect, it } from 'vitest'

import { refusalOf } from './sabrRefusal'

/** An answer with nothing wrong in it; each test overrides what its case is about. */
function answer(overrides = {}) {
  return {
    receivedMediaPart: false,
    chunkCount: 0,
    invalidPoToken: false,
    protectionStatus: 0,
    retriesDueToPolicy: 0,
    httpStatus: 200,
    ...overrides,
  }
}

describe('refusalOf', () => {
  it('reads an empty-body 403 as a refusal', () => {
    // The serving lottery's dud session answers its first request this way
    // (thoughts/2026-12-05-serving-lottery.md), and a session minted on a
    // previous network address answers every request this way. Both are cured
    // by the renewal this verdict triggers.
    expect(refusalOf(answer({ httpStatus: 403 }))).toContain('403')
  })

  it('reads a distrusted token as a refusal, in its own words', () => {
    expect(refusalOf(answer({ invalidPoToken: true }))).toBe('PO token not trusted')
  })

  it('reads pending attestation as a refusal only once its retries are spent', () => {
    expect(refusalOf(answer({ protectionStatus: 2, retriesDueToPolicy: 2 }))).toBe(null)
    expect(refusalOf(answer({ protectionStatus: 2, retriesDueToPolicy: 3 }))).not.toBe(null)
  })

  it('never reads an answer that served media as a refusal', () => {
    expect(refusalOf(answer({ receivedMediaPart: true, httpStatus: 403 }))).toBe(null)
    expect(refusalOf(answer({ receivedMediaPart: true, invalidPoToken: true }))).toBe(null)
  })

  it('leaves a 403 that delivered chunks to the incomplete-segment path', () => {
    expect(refusalOf(answer({ httpStatus: 403, chunkCount: 2 }))).toBe(null)
  })

  it('does not read an ordinary empty 200 as a refusal', () => {
    expect(refusalOf(answer())).toBe(null)
  })

  it('tolerates a missing status', () => {
    expect(refusalOf(answer({ httpStatus: undefined }))).toBe(null)
  })
})
