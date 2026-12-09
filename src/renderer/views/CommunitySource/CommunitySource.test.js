import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import store from '../../store/index'
import { createTestI18n } from '../../testing/i18n'
import { createTestRouter } from '../../testing/router'
import FtElementList from '../../components/FtElementList/FtElementList.vue'
import FtLoader from '../../components/FtLoader/FtLoader.vue'
import CommunitySource from './CommunitySource.vue'
import CommunitiesVoteBadge from '../../components/CommunitiesVoteBadge/CommunitiesVoteBadge.vue'
import { ThumbnailBadgeProbe } from '../../testing/thumbnailBadgeProbe'
import { shippedHackerTubeTaxonomy } from '../../helpers/communities/hackertubeBundle'

vi.mock('../../store/index', async () => {
  const { createFakeStore } = await import('../../testing/store')
  return {
    default: createFakeStore({
      getters: {
        getCommunitiesReady: true,
        getCommunitiesLoading: false,
        getCommunitiesLoadFailed: false,
        getCommunitySources: [],
        getCommunityShares: [],
        getCommunityVideos: {},
        getCommunitiesGrabFailed: false,
        getCommunitiesRefreshing: false,
        getCommunitiesRefreshProgress: { done: 0, total: 0 },
        getCommunitiesLastRefreshAt: null,
        getCommunitiesRefreshFailures: [],
        getCommunitiesSourcesHidden: [],
        getCommunitiesSort: 'votes',
        getCommunitiesSortDescending: true,
        isAnyPromptOpen: false,
        getCommunitySource: () => undefined,
        getCommunityShare: () => undefined,
        getCommunitySourceData: () => undefined,
      },
    }),
  }
})

vi.mock('../../helpers/communities/hackertubeBundle', () => ({
  shippedHackerTubeTaxonomy: vi.fn(() => new Promise(() => {})),
}))

vi.mock('../../helpers/communities/crawlRunner', async () => {
  const { reactive } = await import('vue')
  return {
    communitiesCrawlProgress: reactive({ state: 'idle', requests: 0 }),
    startCommunitiesCrawl: vi.fn(),
  }
})

// helpers/utils imports the router, which imports every view
vi.mock('../../router/index', () => ({ default: {} }))

const HACKERTUBE = { _id: 'hackertube', kind: 'hackertube', url: 'https://hackertube.org', name: 'HackerTube' }
const MEALTIME = { _id: 'lemmy:mealtimevideos@lemmy.cafe', kind: 'lemmy', url: 'https://lemmy.cafe/c/mealtimevideos', name: 'mealtimevideos@lemmy.cafe' }

/**
 * @param {{ _id: string }} source
 * @param {string} videoId
 * @param {number} votes
 */
function share(source, videoId, votes) {
  return { _id: `${source._id}|${videoId}`, sourceId: source._id, videoId, title: videoId, author: '', votes, sharedAt: 0 }
}

/**
 * Opens a source's page as the app would host it, in a router view
 *
 * @param {string} sourceId
 * @param {import('vue').Component | true} [list] what stands in for the wall's list
 */
async function openSourcePage(sourceId, list = true) {
  const router = createTestRouter([
    { path: '/sources/:sourceId', name: 'communitySource', component: CommunitySource },
    { path: '/sources', name: 'sources' },
  ])
  await router.push({ name: 'communitySource', params: { sourceId } })

  const wrapper = mount({ render: () => h(RouterView) }, {
    global: {
      plugins: [createTestI18n(), router, store],
      stubs: { FtElementList: list },
    },
  })
  await flushPromises()

  return { wrapper, router }
}

/** @param {import('@vue/test-utils').VueWrapper} wrapper */
const listed = wrapper => wrapper.findComponent(FtElementList).props('data')

enableAutoUnmount(afterEach)

describe('a source\'s page', () => {
  beforeEach(() => {
    sessionStorage.clear()
    store.dispatched.length = 0
    store.setGetter('getCommunitiesReady', true)
    store.setGetter('getCommunitiesGrabFailed', false)
    store.setGetter('getCommunitiesLoadFailed', false)
    store.setGetter('getCommunitySources', [HACKERTUBE, MEALTIME])
    store.setGetter('getCommunitiesSourcesHidden', [])
    store.setGetter('getCommunitiesSort', 'votes')
    store.setGetter('getCommunitiesSortDescending', true)
    store.setGetter('getCommunityShares', [
      share(HACKERTUBE, 'aaaaaaaaaaa', 20),
      share(MEALTIME, 'aaaaaaaaaaa', 100),
      share(MEALTIME, 'bbbbbbbbbbb', 3),
      share(HACKERTUBE, 'ccccccccccc', 5),
    ])
  })

  afterEach(() => {
    store.setGetter('getCommunitySource', () => undefined)
    store.setGetter('getCommunityShare', () => undefined)
    store.setGetter('getCommunitySourceData', () => undefined)
  })

  it('has the category select on HackerTube\'s page, whatever its chip on Communities, and not on another source\'s', async () => {
    const taxonomy = { version: 'v', areas: [{ id: 'sci', name: 'Science', categories: [{ id: 'physics', name: 'Physics' }] }] }
    store.setGetter('getCommunitySourceData', id => id === HACKERTUBE._id ? { _id: id, generated: 'g', taxonomy } : undefined)
    store.setGetter('getCommunitiesSourcesHidden', [HACKERTUBE._id])
    store.setGetter('getCommunityShares', [
      { ...share(HACKERTUBE, 'aaaaaaaaaaa', 20), categories: ['physics'] },
      share(HACKERTUBE, 'ccccccccccc', 5),
      share(MEALTIME, 'bbbbbbbbbbb', 3),
    ])

    const { wrapper } = await openSourcePage(HACKERTUBE._id)
    await wrapper.find('select.categorySelect').setValue('physics')
    expect(listed(wrapper).map(video => video.videoId)).toEqual(['aaaaaaaaaaa'])
    wrapper.unmount()

    const { wrapper: other } = await openSourcePage(MEALTIME._id)
    expect(other.find('select.categorySelect').exists()).toBe(false)
    expect(listed(other).map(video => video.videoId)).toEqual(['bbbbbbbbbbb'])
  })

  describe('HackerTube\'s category select', () => {
    const TAXONOMY = {
      version: 'v',
      areas: [
        { id: 'cs', name: 'Computing', categories: [{ id: 'compilers', name: 'Compilers' }, { id: 'databases', name: 'Databases' }] },
        { id: 'sci', name: 'Science', categories: [{ id: 'physics', name: 'Physics' }] },
      ],
    }

    beforeEach(() => {
      store.setGetter('getCommunitySourceData', id => id === HACKERTUBE._id ? { _id: id, generated: 'g', taxonomy: TAXONOMY } : undefined)
      store.setGetter('getCommunityShares', [
        { ...share(HACKERTUBE, 'aaaaaaaaaaa', 20), categories: ['compilers'] },
        { ...share(HACKERTUBE, 'ccccccccccc', 5), categories: ['physics'] },
      ])
    })

    /** @param {import('@vue/test-utils').VueWrapper} wrapper */
    const select = wrapper => wrapper.find('select.categorySelect')

    it('lists HackerTube\'s categories by name, grouped by area, after All, which is chosen', async () => {
      const { wrapper } = await openSourcePage(HACKERTUBE._id)

      expect(select(wrapper).findAll('optgroup').map(group => [group.attributes('label'), group.findAll('option').map(option => option.text())])).toEqual([
        ['Computing', ['Compilers', 'Databases']],
        ['Science', ['Physics']],
      ])
      expect(select(wrapper).find('option').text()).toBe('All')
      expect(select(wrapper).element.value).toBe('')
      expect(wrapper.find(`label[for="${select(wrapper).attributes('id')}"]`).text()).toBe('Category')
    })

    it('keeps the choice for the session, and clears it on All', async () => {
      const { wrapper } = await openSourcePage(HACKERTUBE._id)
      await select(wrapper).setValue('physics')
      expect(sessionStorage.getItem('communitiesCategory')).toBe('physics')
      wrapper.unmount()

      const { wrapper: again } = await openSourcePage(HACKERTUBE._id)
      expect(select(again).element.value).toBe('physics')
      expect(listed(again).map(video => video.videoId)).toEqual(['ccccccccccc'])

      await select(again).setValue('')
      expect(listed(again).map(video => video.videoId)).toEqual(['aaaaaaaaaaa', 'ccccccccccc'])
      expect(sessionStorage.getItem('communitiesCategory')).toBeNull()
    })

    it('says so when nothing is in the category', async () => {
      const { wrapper } = await openSourcePage(HACKERTUBE._id)
      await select(wrapper).setValue('databases')

      expect(wrapper.find('.message').text()).toBe('Nothing here is in this category.')
    })

    it('takes a choice the taxonomy no longer has for All', async () => {
      sessionStorage.setItem('communitiesCategory', 'gone')
      const { wrapper } = await openSourcePage(HACKERTUBE._id)

      expect(select(wrapper).element.value).toBe('')
      expect(listed(wrapper)).toHaveLength(2)
    })

    it('lists the shipped bundle\'s categories where none are kept', async () => {
      store.setGetter('getCommunitySourceData', () => undefined)
      vi.mocked(shippedHackerTubeTaxonomy).mockResolvedValueOnce(TAXONOMY)

      const { wrapper } = await openSourcePage(HACKERTUBE._id)

      expect(shippedHackerTubeTaxonomy).toHaveBeenCalled()
      expect(select(wrapper).findAll('optgroup')).toHaveLength(2)
    })
  })

  it('gives every card the vote badge of this source\'s share alone: its votes, and on hover its why and its discussion', async () => {
    const shares = [
      { ...share(MEALTIME, 'aaaaaaaaaaa', 100), why: 'Worth a lunch', discussionUrl: 'https://lemmy.cafe/post/1' },
      share(HACKERTUBE, 'aaaaaaaaaaa', 20),
    ]
    store.setGetter('getCommunityShares', shares)
    store.setGetter('getCommunitySource', id => [HACKERTUBE, MEALTIME].find(source => source._id === id))
    store.setGetter('getCommunityShare', id => shares.find(each => each._id === id))

    const { wrapper } = await openSourcePage(MEALTIME._id, ThumbnailBadgeProbe)

    expect(wrapper.findAllComponents(CommunitiesVoteBadge).map(badge => badge.props('sourceId'))).toEqual([MEALTIME._id])
    expect(wrapper.find('button.votes').text()).toBe('▲ 100')
    await wrapper.find('.communitiesVoteBadge').trigger('pointerenter')
    expect(wrapper.find('.why').text()).toBe('Worth a lunch')
    expect(wrapper.find('a.discussion').attributes('href')).toBe('https://lemmy.cafe/post/1')
    expect(wrapper.find('.sources').exists()).toBe(false)
  })

  it('is the wall of that source\'s videos alone, in the order of its own votes', async () => {
    const { wrapper } = await openSourcePage(MEALTIME._id)

    expect(listed(wrapper).map(video => [video.videoId, video.community.votes])).toEqual([
      ['aaaaaaaaaaa', 100],
      ['bbbbbbbbbbb', 3],
    ])
    expect(wrapper.findComponent(FtElementList).props('aiWall')).toBe(true)
  })

  it('opens Communities, as Communities does, so that the bundle, a refresh and the crawl happen from here too', async () => {
    await openSourcePage(MEALTIME._id)

    expect(store.dispatched.map(({ type }) => type)).toEqual(['openCommunities', 'refreshCommunitiesIfDue'])
  })

  it('says what the source is, what kind of place, and the instance it is on, linked', async () => {
    const { wrapper } = await openSourcePage(MEALTIME._id)

    expect(wrapper.find('.sourceName').text()).toBe('mealtimevideos@lemmy.cafe')
    expect(wrapper.find('.sourceAbout').text()).toContain('Lemmy community')
    expect(wrapper.find('.sourceAbout a').attributes('href')).toBe('https://lemmy.cafe/c/mealtimevideos')
    expect(wrapper.find('.sourceAbout a').text()).toBe('lemmy.cafe')
  })

  it('carries HackerTube\'s credit on HackerTube\'s page, with links, and on no other', async () => {
    const { wrapper } = await openSourcePage(HACKERTUBE._id)

    const credit = wrapper.find('.credit')
    expect(credit.text()).toBe('Videos and notes from HackerTube, built on the open-index/hacker-news dataset, under ODC-By 1.0.')
    expect(credit.findAll('a').map(link => link.attributes('href'))).toEqual([
      'https://hackertube.org',
      'https://huggingface.co/datasets/open-index/hacker-news',
      'https://opendatacommons.org/licenses/by/1-0/',
    ])
    expect(listed(wrapper).map(video => [video.videoId, video.community.votes])).toEqual([
      ['aaaaaaaaaaa', 20],
      ['ccccccccccc', 5],
    ])

    const other = await openSourcePage(MEALTIME._id)
    expect(other.wrapper.find('.credit').exists()).toBe(false)
  })

  it('says a source is not followed, with the way to those that are, and opens nothing', async () => {
    const { wrapper } = await openSourcePage('lemmy:gone@lemmy.example')

    expect(wrapper.find('.message').text()).toBe('This source is not followed. Sources lists those that are.')
    expect(wrapper.find('.message a').attributes('href')).toBe('/sources')
    expect(wrapper.findComponent(FtElementList).exists()).toBe(false)
    expect(store.dispatched).toEqual([])
  })

  it('stops being the source\'s page when it is unfollowed, as from another window', async () => {
    const { wrapper } = await openSourcePage(MEALTIME._id)

    store.setGetter('getCommunitySources', [HACKERTUBE])
    await flushPromises()

    expect(wrapper.find('.message').text()).toContain('not followed')
  })

  it('says the bundle could not be loaded only on HackerTube\'s page, whose videos it is', async () => {
    store.setGetter('getCommunitiesLoadFailed', true)
    store.setGetter('getCommunityShares', [])

    const hackerTube = await openSourcePage(HACKERTUBE._id)
    expect(hackerTube.wrapper.find('.message').text()).toContain('could not be loaded')

    const community = await openSourcePage(MEALTIME._id)
    expect(community.wrapper.find('.message').text()).toBe('Nothing has been shared here yet.')
  })

  it('waits for the datastore before saying anything', async () => {
    store.setGetter('getCommunitiesReady', false)
    store.setGetter('getCommunitySources', [])

    const { wrapper } = await openSourcePage(MEALTIME._id)

    expect(wrapper.findComponent(FtLoader).exists()).toBe(true)
    expect(wrapper.find('.message').exists()).toBe(false)
  })

  it('keeps the width of its wall apart from Communities\' and from other sources\'', async () => {
    sessionStorage.setItem('communitiesLimit', '1')
    sessionStorage.setItem(`communitiesLimit:${HACKERTUBE._id}`, '1')

    const { wrapper } = await openSourcePage(MEALTIME._id)

    expect(listed(wrapper)).toHaveLength(2)
  })

  it('has the toolbar of Communities without the source chips: the refresh, the pills and the sort', async () => {
    const { wrapper } = await openSourcePage(MEALTIME._id)

    expect(wrapper.find('.chipRow').exists()).toBe(false)
    expect(wrapper.find('.controlRow').classes()).toContain('withoutChips')
    expect(wrapper.find('.pageControls').text()).toContain('Watched')
    expect(wrapper.find('.pageControls').text()).toContain('AI')
    expect(wrapper.find('select.sortSelect').element.value).toBe('votes')
  })

  it('shows its videos even with its chip off on Communities', async () => {
    store.setGetter('getCommunitiesSourcesHidden', [MEALTIME._id])

    const { wrapper } = await openSourcePage(MEALTIME._id)

    expect(listed(wrapper).map(video => video.videoId)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb'])
  })

  it('is in the order chosen by its own shares\' dates, not another source\'s', async () => {
    store.setGetter('getCommunitiesSort', 'shared')
    store.setGetter('getCommunityShares', [
      { ...share(MEALTIME, 'aaaaaaaaaaa', 1), sharedAt: 10 },
      { ...share(HACKERTUBE, 'aaaaaaaaaaa', 1), sharedAt: 99 },
      { ...share(MEALTIME, 'bbbbbbbbbbb', 1), sharedAt: 20 },
    ])

    const { wrapper } = await openSourcePage(MEALTIME._id)

    expect(listed(wrapper).map(video => [video.videoId, video.community.sharedAt])).toEqual([
      ['bbbbbbbbbbb', 20],
      ['aaaaaaaaaaa', 10],
    ])
  })

  describe('stepping between sources with ctrl and the arrows', () => {
    const ZED = { _id: 'lemmy:zed@zed.example', kind: 'lemmy', url: 'https://zed.example/c/zed', name: 'zed@zed.example' }

    beforeEach(() => {
      // Not in name order, which is the order the keys step in
      store.setGetter('getCommunitySources', [ZED, MEALTIME, HACKERTUBE])
    })

    /** @param {KeyboardEventInit} init */
    const press = async (init) => {
      document.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, cancelable: true, ...init }))
      await flushPromises()
    }

    const sourceId = router => router.currentRoute.value.params.sourceId

    it('steps to the next followed source by name on ctrl+right, wrapping at the end, and back on ctrl+left', async () => {
      const { router } = await openSourcePage(MEALTIME._id)

      await press({ key: 'ArrowRight' })
      expect(router.currentRoute.value.name).toBe('communitySource')
      expect(sourceId(router)).toBe(ZED._id)

      await press({ key: 'ArrowRight' })
      expect(sourceId(router)).toBe(HACKERTUBE._id)

      await press({ key: 'ArrowLeft' })
      expect(sourceId(router)).toBe(ZED._id)
    })

    // The top bar's switcher does the same from the same state (TopNav.test.js), and the
    // two are meant to agree: a change to either call site should fail one of them
    it('steps from the edge it is stepped towards when the source in the route is no longer followed', async () => {
      const { router } = await openSourcePage('lemmy:gone@lemmy.example')

      await press({ key: 'ArrowRight' })
      expect(sourceId(router)).toBe(HACKERTUBE._id)

      await router.push({ name: 'communitySource', params: { sourceId: 'lemmy:gone@lemmy.example' } })
      await press({ key: 'ArrowLeft' })
      expect(sourceId(router)).toBe(ZED._id)
    })

    it('does not step on a key held down, while typing, or without ctrl, nor once the page is left, and keeps a held key from scrolling', async () => {
      const { wrapper, router } = await openSourcePage(MEALTIME._id)
      const push = vi.spyOn(router, 'push')

      const held = new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, repeat: true, cancelable: true })
      document.dispatchEvent(held)
      expect(held.defaultPrevented).toBe(true)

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

    it('does not step while a select has focus, nor while a prompt is open, and leaves the key to them', async () => {
      const { router } = await openSourcePage(MEALTIME._id)
      const push = vi.spyOn(router, 'push')

      const select = document.createElement('select')
      document.body.appendChild(select)
      select.focus()
      const inSelect = new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true })
      select.dispatchEvent(inSelect)
      select.remove()

      store.setGetter('isAnyPromptOpen', true)
      const underPrompt = new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true })
      document.body.dispatchEvent(underPrompt)
      store.setGetter('isAnyPromptOpen', false)

      expect(push).not.toHaveBeenCalled()
      expect([inSelect.defaultPrevented, underPrompt.defaultPrevented]).toEqual([false, false])
    })
  })
})
