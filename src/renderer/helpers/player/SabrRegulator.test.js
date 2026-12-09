import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createSabrRegulator, SabrReloadLoopError } from './SabrRegulator'

// The sessions themselves are the player's business. What is wanted here is
// the `recovery` object the regulator hands each one, which is where every
// decision this file is about is taken, and which nothing else exposes.
const sessions = vi.hoisted(() => [])

vi.mock('./SabrSchemePlugin', () => ({
  createSabrSession: vi.fn((sabrData, recovery) => {
    const session = { sabrData, recovery, cleanup: vi.fn() }
    sessions.push(session)
    return session
  }),
}))

const VIDEO_ID = 'dQw4w9WgXcQ'

const SERVER_RELOAD = 'the server asked for a player reload'

/**
 * A regulator serving one player, and the `recovery` its session was given.
 *
 * The player is a stand-in with no media element, so the buffer reads as
 * empty everywhere. That is what a video which has never served looks like,
 * which is the case every test here is about.
 */
function serving() {
  const regulator = createSabrRegulator()

  regulator.attach({
    getPlayer: () => ({ getMediaElement: () => null, getBufferedInfo: () => ({ total: [] }) }),
    getManifest: () => ({ variants: [] }),
    playerWidth: { value: 1280 },
    playerHeight: { value: 720 },
  })

  regulator.startSession({ videoId: VIDEO_ID, url: 'https://rr1---sn.googlevideo.com/sabr', poToken: 'token', ustreamerConfig: 'config', clientInfo: {} })

  return { regulator, recovery: sessions.at(-1).recovery }
}

/** What a session reports when the server sends a `RELOAD_PLAYER_RESPONSE` part */
function serverAsksForAReload(recovery, { sessionEnded = false } = {}) {
  return recovery.decideOnServerReload({ description: SERVER_RELOAD, sessionEnded })
}

beforeEach(() => {
  sessions.length = 0
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('a server requested player reload', () => {
  it('is answered in place, which keeps the player and the buffer', () => {
    const { recovery } = serving()

    // Not `rebuild`: that unloads the player for 8 to 10 seconds, and the
    // server is asking for a fresh player response, not for a new player
    expect(serverAsksForAReload(recovery).action).toBe('refresh')
  })

  it('is answered again for as long as the server keeps asking, within the patience', () => {
    const { recovery } = serving()

    for (let second = 0; second < 29; second++) {
      expect(serverAsksForAReload(recovery).action).toBe('refresh')
      vi.advanceTimersByTime(1000)
    }
  })

  it('falls back to another format once the patience runs out', () => {
    const { recovery } = serving()

    serverAsksForAReload(recovery)
    recovery.noteServerReloadAnswered(SERVER_RELOAD)

    vi.advanceTimersByTime(30_000)

    const decision = serverAsksForAReload(recovery)

    // `fall-back`, not `give-up`: the ladder's verdict stops the video with
    // an error, and on the 9th of December 2026 the legacy formats played
    // this video when SABR could not. See
    // thoughts/2026-12-09-server-reload-loop.md
    expect(decision.action).toBe('fall-back')
    expect(decision.error).toBeInstanceOf(SabrReloadLoopError)
    expect(decision.error.message).toContain('1 fresh player response')
  })

  it('never runs on, however long the server goes on asking', () => {
    const { recovery } = serving()

    serverAsksForAReload(recovery)

    // Running on is what the regulator used to answer with once its budget
    // was spent, and it meant doing nothing at all: the server asked about
    // 1,900 more times and the viewer watched a spinner until shaka's own
    // segment timeout fired, minutes later
    for (const elapsed of [60_000, 600_000, 3_600_000]) {
      vi.advanceTimersByTime(elapsed)

      expect(serverAsksForAReload(recovery).action).toBe('fall-back')
    }
  })

  it('starts its patience afresh once media arrives', () => {
    const { recovery } = serving()

    serverAsksForAReload(recovery)
    vi.advanceTimersByTime(29_000)

    recovery.noteMediaServed()
    vi.advanceTimersByTime(29_000)

    // The clock measures one episode of the server asking, not the video's
    // whole life: media is proof that the last response we fetched was the
    // answer, so a later reload is about something else
    expect(serverAsksForAReload(recovery).action).toBe('refresh')
  })

  it('is not answered at all once the session has been ended under it', () => {
    const { recovery } = serving()

    // An in place answer leaves the session alive, so audio and video both
    // reach a decision and both are told to refresh; only the first of them
    // starts one. A session ended by something heavier is a different matter:
    // there is no longer anything to refresh
    expect(serverAsksForAReload(recovery, { sessionEnded: true }).action).toBe('abort')
  })

  it('does not spend the session rebuilds that attestation recovery needs', () => {
    const { recovery } = serving()

    for (let second = 0; second < 10; second++) {
      serverAsksForAReload(recovery)
      recovery.noteServerReloadAnswered(SERVER_RELOAD)
      vi.advanceTimersByTime(1000)
    }

    // A refusal arriving after all that still finds both rebuilds unspent:
    // the two budgets answer different questions and used to share a counter
    const abandoned = recovery.decideOnRefreshAbandoned({ reason: 'formats changed', sessionEnded: false })

    expect(abandoned.action).toBe('rebuild')
    expect(abandoned.log).toContain('reload 1 of 2')
  })
})
