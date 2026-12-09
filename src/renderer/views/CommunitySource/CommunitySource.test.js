import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import store from '../../store/index'
import { mountWithApp } from '../../testing/mount'
import { createTestRouter } from '../../testing/router'
import CommunitySource from './CommunitySource.vue'

vi.mock('../../store/index', async () => {
  const { createFakeStore } = await import('../../testing/store')
  return {
    default: createFakeStore({
      getters: {
        getCommunitiesReady: true,
        getCommunitiesGrabFailed: false,
        getCommunitySources: [],
      },
    }),
  }
})

// The wall has its own tests: here the page's keys are what is under test
vi.mock('../../components/CommunitiesWall/CommunitiesWall.vue', () => ({
  default: { name: 'CommunitiesWall', render: () => null },
}))

const ALPHA = { _id: 'a', kind: 'lemmy', url: 'https://a.example/c/a', name: 'Alpha' }
const BETA = { _id: 'b', kind: 'lemmy', url: 'https://b.example/c/b', name: 'Beta' }
const GAMMA = { _id: 'c', kind: 'lemmy', url: 'https://c.example/c/c', name: 'Gamma' }

/** @param {string} sourceId */
async function mountSourcePage(sourceId) {
  const router = createTestRouter([
    { path: '/sources', name: 'sources' },
    { path: '/sources/:sourceId', name: 'communitySource' },
  ])
  await router.push(`/sources/${sourceId}`)

  const wrapper = mountWithApp(CommunitySource, { store, router })
  await flushPromises()
  return { wrapper, router }
}

/** @param {KeyboardEventInit} init */
async function press(init) {
  document.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, ...init }))
  await flushPromises()
}

enableAutoUnmount(afterEach)

describe('a source\'s own page', () => {
  beforeEach(() => {
    store.setGetter('getCommunitiesReady', true)
    store.setGetter('getCommunitiesGrabFailed', false)
    // Not in name order, which is the order the keys step in
    store.setGetter('getCommunitySources', [GAMMA, ALPHA, BETA])
  })

  it('steps to the next followed source by name on ctrl+right, wrapping at the end, and back on ctrl+left', async () => {
    const { router } = await mountSourcePage('c')

    await press({ key: 'ArrowRight' })
    expect(router.currentRoute.value).toMatchObject({ name: 'communitySource', params: { sourceId: 'a' } })

    await press({ key: 'ArrowLeft' })
    expect(router.currentRoute.value).toMatchObject({ name: 'communitySource', params: { sourceId: 'c' } })

    await press({ key: 'ArrowLeft' })
    expect(router.currentRoute.value).toMatchObject({ name: 'communitySource', params: { sourceId: 'b' } })
  })

  it('does not step on a key held down, while typing, without ctrl, or once the page is left', async () => {
    const { wrapper, router } = await mountSourcePage('c')
    const push = vi.spyOn(router, 'push')

    await press({ key: 'ArrowRight', repeat: true })
    await press({ key: 'ArrowRight', ctrlKey: false })

    const input = document.createElement('input')
    input.classList.add('ft-input')
    document.body.appendChild(input)
    input.focus()
    await press({ key: 'ArrowRight' })
    input.remove()

    expect(push).not.toHaveBeenCalled()

    wrapper.unmount()
    await press({ key: 'ArrowRight' })

    expect(push).not.toHaveBeenCalled()
  })
})
