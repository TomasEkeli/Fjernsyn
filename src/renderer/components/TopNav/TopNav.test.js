import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import { openInternalPath, showToast } from '../../helpers/utils'
import { openPeerTubeEntry } from '../../platform/entryPoints'
import store from '../../store/index'
import { installPlatformLayer } from '../../platform/vue.js'
import { mountWithApp } from '../../testing/mount'
import { createTestRouter } from '../../testing/router'
import CommunitiesCollectionSwitcher from '../CommunitiesCollectionSwitcher/CommunitiesCollectionSwitcher.vue'
import FtProfileSelector from '../FtProfileSelector/FtProfileSelector.vue'
import TopNav from './TopNav.vue'

// Only the fork's hook in `goToSearch` is under test here: the search bar
// hands its text to the PeerTube entry point first, and to the YouTube parser
// only when that hands it back

vi.mock('../../store/index', async () => {
  const { createFakeStore } = await import('../../testing/store')
  return {
    default: createFakeStore({
      getters: {
        getLatestMatchingSearchHistoryNames: () => [],
        getLatestSearchHistoryNames: [],
        getEnablePeerTube: false,
        getDefaultSearchScope: 'youtube',
        getSearchRememberedParameters: null,
        getSearchLatched: false,
        getRememberSearchHistory: false,
        getCommunitySources: [],
        getCommunitiesCollections: [],
        getCommunitiesActiveStop: '',
      },
    }),
  }
})

vi.mock('../../platform/entryPoints', () => ({ openPeerTubeEntry: vi.fn() }))

vi.mock('../../helpers/utils', async (importOriginal) => ({
  ...await importOriginal(),
  openInternalPath: vi.fn(),
  showToast: vi.fn(),
}))

const searchInput = vi.hoisted(() => ({ setText: null }))

vi.mock('../../helpers/api/local', () => ({
  clearLocalSearchSuggestionsSession: vi.fn(),
  getLocalClip: vi.fn(),
  getLocalSearchSuggestions: vi.fn(),
}))

vi.mock('../../helpers/api/invidious', () => ({
  getClipInvidious: vi.fn(),
  getInvidiousSearchSuggestions: vi.fn(),
}))

const FtInputStub = defineComponent({
  name: 'FtInput',
  setup(_props, { expose }) {
    searchInput.setText = vi.fn()
    expose({ blur: vi.fn(), setText: searchInput.setText })
    return () => h('input', { class: 'searchInput' })
  },
})

const STUBS = {
  FtInput: FtInputStub,
  FtProfileSelector: true,
  FtIconButton: true,
  FtYtDlpDownloads: true,
  FontAwesomeIcon: true,
}

/**
 * @param {object} [options]
 * @param {string} [options.path] the page the bar is on
 * @param {Element} [options.attachTo] for a test that moves focus, which jsdom does only in the document
 */
async function mountTopNav({ path = '/subscriptions', attachTo } = {}) {
  const router = createTestRouter([
    { path: '/subscriptions', meta: { title: 'Subscriptions' } },
    // Where the logo leads, which its tooltip names
    { path: '/about', meta: { title: 'About' } },
    { path: '/communities', name: 'communities' },
    { path: '/sources', name: 'sources' },
    { path: '/sources/:sourceId', name: 'communitySource' },
  ])
  await router.push(path)

  const wrapper = mountWithApp(TopNav, { store, router, stubs: STUBS, attachTo })
  await flushPromises()
  return wrapper
}

/** @param {import('@vue/test-utils').VueWrapper} wrapper */
async function search(wrapper, text, { shiftKey = false, ctrlKey = false } = {}) {
  wrapper.findComponent({ name: 'FtInput' }).vm.$emit('click', text, { event: { shiftKey, ctrlKey } })
  await flushPromises()
}

const youtubeUrlInfoRequests = () => store.dispatched.filter(({ type }) => type === 'getYoutubeUrlInfo')

beforeEach(() => {
  window.ftElectron = {
    getNavigationHistory: vi.fn(async () => [{ label: '', active: true }]),
    handleUpdateSearchInputText: vi.fn(),
  }
  // The bar reads it whenever the route changes, which a switcher's pick makes it do
  window.navigation = { canGoBack: false, canGoForward: false }
  store.dispatched.length = 0
  store.setGetter('getEnablePeerTube', false)
  store.setGetter('getSearchRememberedParameters', null)
  store.setGetter('getSearchLatched', false)
  store.setGetter('getRememberSearchHistory', false)
  store.setGetter('getCommunitySources', [])
  store.setGetter('getCommunitiesCollections', [])
  store.setGetter('getCommunitiesActiveStop', '')
  openInternalPath.mockClear()
  showToast.mockClear()
  openPeerTubeEntry.mockReset()

  youtubeUrlInfo = { urlType: 'video', videoId: 'dQw4w9WgXcQ' }
})

// The YouTube parser's answer to `getYoutubeUrlInfo`, per test
let youtubeUrlInfo

const recordingDispatch = store.dispatch
store.dispatch = (type, payload) => {
  const result = recordingDispatch(type, payload)
  return type === 'getYoutubeUrlInfo' ? Promise.resolve(youtubeUrlInfo) : result
}

afterEach(() => {
  delete window.ftElectron
  delete window.navigation
  vi.unstubAllGlobals()
})

describe('the search bar', () => {
  it('opens what the PeerTube entry point opened, and does not ask the YouTube parser', async () => {
    openPeerTubeEntry.mockResolvedValue('opened')
    const wrapper = await mountTopNav()

    await search(wrapper, 'https://video.blender.org/w/9c9de5e8-0a1e-484a-b099-e80766180a6d', { shiftKey: true })

    expect(openPeerTubeEntry).toHaveBeenCalledWith('https://video.blender.org/w/9c9de5e8-0a1e-484a-b099-e80766180a6d', {
      doCreateNewWindow: true,
      searchQueryText: 'https://video.blender.org/w/9c9de5e8-0a1e-484a-b099-e80766180a6d',
    })
    expect(youtubeUrlInfoRequests()).toEqual([])
  })

  it('stops when the PeerTube entry point stopped, searching nothing', async () => {
    openPeerTubeEntry.mockResolvedValue('stopped')
    const wrapper = await mountTopNav()

    await search(wrapper, 'https://down.example/w/9c9de5e8-0a1e-484a-b099-e80766180a6d')

    expect(youtubeUrlInfoRequests()).toEqual([])
    expect(openInternalPath).not.toHaveBeenCalled()
  })

  it('goes on to the YouTube parser, as before, when the PeerTube entry point hands the text back', async () => {
    openPeerTubeEntry.mockResolvedValue(null)
    const wrapper = await mountTopNav()

    await search(wrapper, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')

    expect(youtubeUrlInfoRequests()).toEqual([{ type: 'getYoutubeUrlInfo', payload: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }])
    expect(openInternalPath).toHaveBeenCalledWith({
      path: '/watch/dQw4w9WgXcQ',
      query: {},
      doCreateNewWindow: false,
      searchQueryText: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    })
  })

  it('clears the search bar when the PeerTube page opened in a new window', async () => {
    openPeerTubeEntry.mockResolvedValue('opened')
    const wrapper = await mountTopNav()

    await search(wrapper, 'blender_studio@video.blender.org', { shiftKey: true })

    expect(searchInput.setText).toHaveBeenCalledWith('')
  })

  it.each([
    ['opened in this window', 'opened', false],
    ['stopped', 'stopped', true],
  ])('leaves the search bar as it is when the PeerTube entry point %s', async (_what, outcome, shiftKey) => {
    openPeerTubeEntry.mockResolvedValue(outcome)
    const wrapper = await mountTopNav()

    await search(wrapper, 'blender_studio@video.blender.org', { shiftKey })

    expect(searchInput.setText).not.toHaveBeenCalled()
  })
})

// Through the real entry point and the real layer, with only the network faked
describe('the search bar, with PeerTube on', () => {
  const EMAIL = 'jane.doe@example.com'

  beforeEach(async () => {
    const { openPeerTubeEntry: realOpenPeerTubeEntry } = await vi.importActual('../../platform/entryPoints')
    openPeerTubeEntry.mockImplementation(realOpenPeerTubeEntry)
    store.setGetter('getEnablePeerTube', true)
    // Only its `provide` is used; nothing here reads the provided layer
    installPlatformLayer({ provide: () => {} }, store)
    youtubeUrlInfo = { urlType: 'invalid_url' }
  })

  const searchFor = text => ({
    path: `/search/${encodeURIComponent(text)}`,
    query: { scope: 'youtube' },
    doCreateNewWindow: false,
    searchQueryText: text,
  })

  it.each([
    ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['is failing', async () => new Response('', { status: 503 })],
    ['refuses', async () => new Response('', { status: 403 })],
    ['is rate limiting', async () => new Response('', { status: 429, headers: { 'Retry-After': '5' } })],
    ['is not PeerTube', async () => new Response('<html></html>', { status: 404 })],
  ])('searches YouTube for an email address whose host %s, saying nothing', async (_what, answer) => {
    const fetch = vi.fn(answer)
    vi.stubGlobal('fetch', fetch)
    const wrapper = await mountTopNav()

    await search(wrapper, EMAIL)

    expect(fetch).toHaveBeenCalledOnce()
    expect(youtubeUrlInfoRequests()).toEqual([{ type: 'getYoutubeUrlInfo', payload: EMAIL }])
    expect(openInternalPath).toHaveBeenCalledWith(searchFor(EMAIL))
    expect(showToast).not.toHaveBeenCalled()
  })

  it('stops, with a toast, on a PeerTube URL whose host cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    const wrapper = await mountTopNav()

    await search(wrapper, 'https://down.example/w/9c9de5e8-0a1e-484a-b099-e80766180a6d')

    expect(youtubeUrlInfoRequests()).toEqual([])
    expect(openInternalPath).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledOnce()
  })
})

describe('the search bar, searching on the layer\'s search page', () => {
  const remembered = { scope: 'youtube', sort: 'views', time: 'week' }

  beforeEach(() => {
    openPeerTubeEntry.mockResolvedValue(null)
    youtubeUrlInfo = { urlType: 'invalid_url' }
  })

  it('shows the pill in place of the filter button, once something is remembered', async () => {
    let wrapper = await mountTopNav()
    expect(wrapper.find('.navFilterButton').exists()).toBe(false)
    expect(wrapper.find('.searchPill').exists()).toBe(false)

    store.setGetter('getSearchRememberedParameters', remembered)
    wrapper = await mountTopNav()

    expect(wrapper.find('.searchPill .pillWords').text()).toBe('YouTube · most viewed · this week')
  })

  it('searches the text without filters, in the default scope, while the pill is not lit', async () => {
    store.setGetter('getSearchRememberedParameters', remembered)
    const wrapper = await mountTopNav()

    await search(wrapper, 'blender')

    expect(openInternalPath).toHaveBeenCalledWith({
      path: '/search/blender',
      query: { scope: 'youtube' },
      doCreateNewWindow: false,
      searchQueryText: 'blender',
    })
  })

  it('searches with the remembered set while the pill is lit', async () => {
    store.setGetter('getSearchRememberedParameters', remembered)
    store.setGetter('getSearchLatched', true)
    const wrapper = await mountTopNav()

    await search(wrapper, 'blender')

    expect(openInternalPath.mock.calls[0][0].query).toEqual({ scope: 'youtube', sort: 'views', time: 'week' })
  })

  it('runs the opposite of the pill on Ctrl+Enter, this once, and leaves the pill as it was', async () => {
    store.setGetter('getSearchRememberedParameters', remembered)
    store.setGetter('getSearchLatched', true)
    const wrapper = await mountTopNav()

    await search(wrapper, 'blender', { ctrlKey: true })

    expect(openInternalPath.mock.calls[0][0].query).toEqual({ scope: 'youtube' })
    expect(store.dispatched.filter(({ type }) => type === 'updateSearchLatched')).toEqual([])
  })

  it('keeps Shift for a new window', async () => {
    const wrapper = await mountTopNav()

    await search(wrapper, 'blender', { shiftKey: true })

    expect(openInternalPath.mock.calls[0][0]).toMatchObject({ path: '/search/blender', doCreateNewWindow: true })
  })

  it('reads operators out of the text, and makes what they set the remembered set', async () => {
    store.setGetter('getRememberSearchHistory', true)
    const wrapper = await mountTopNav()

    await search(wrapper, 'blender sort:views time:year')

    expect(openInternalPath.mock.calls[0][0]).toMatchObject({
      path: '/search/blender',
      query: { scope: 'youtube', sort: 'views', time: 'year' },
      searchQueryText: 'blender sort:views time:year',
    })
    expect(store.dispatched).toContainEqual({
      type: 'updateSearchRememberedParameters',
      payload: expect.objectContaining({ scope: 'youtube', sort: 'views', time: 'year' }),
    })
    expect(store.dispatched).toContainEqual({ type: 'updateSearchLatched', payload: true })
    expect(store.dispatched).toContainEqual({ type: 'updateSearchHistoryEntry', payload: expect.objectContaining({ _id: 'blender sort:views time:year' }) })
  })

  it('goes nowhere, and writes nothing, when only operators were typed', async () => {
    const wrapper = await mountTopNav()

    await search(wrapper, 'sort:date lang:no')

    expect(openInternalPath).not.toHaveBeenCalled()
    expect(store.dispatched.filter(({ type }) => type.startsWith('updateSearch'))).toEqual([])
  })

  it('still opens a YouTube URL as before', async () => {
    youtubeUrlInfo = { urlType: 'video', videoId: 'dQw4w9WgXcQ' }
    const wrapper = await mountTopNav()

    await search(wrapper, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')

    expect(openInternalPath.mock.calls[0][0].path).toBe('/watch/dQw4w9WgXcQ')
  })
})

// Communities has no profiles, so the switcher of its collections stands in
// the profile selector's place there and nowhere else
describe('the collection switcher', () => {
  const ALPHA = { _id: 'a', kind: 'lemmy', name: 'Alpha' }
  const BETA = { _id: 'b', kind: 'lemmy', name: 'Beta' }
  // The ring: All sources, the collection Music, and Beta, the source in no collection
  const MUSIC = [{ id: 's1', name: 'Music', sourceIds: ['a'] }]

  /** @type {import('@vue/test-utils').VueWrapper[]} */
  const attached = []

  beforeEach(() => {
    store.setGetter('getCommunitySources', [ALPHA, BETA])
    store.setGetter('getCommunitiesCollections', MUSIC)
  })

  afterEach(() => {
    attached.splice(0).forEach(wrapper => wrapper.unmount())
  })

  /** @param {string} [path] */
  async function mountOn(path = '/communities') {
    const wrapper = await mountTopNav({ path, attachTo: document.body })
    attached.push(wrapper)
    return wrapper
  }

  it.each([
    ['Communities', '/communities'],
    ['a source\'s page', '/sources/a'],
  ])('takes the profile selector\'s place on %s', async (_page, path) => {
    const wrapper = await mountOn(path)

    expect(wrapper.findComponent(CommunitiesCollectionSwitcher).exists()).toBe(true)
    expect(wrapper.findComponent(FtProfileSelector).exists()).toBe(false)
  })

  it('shows the collection the wall is on, on Communities', async () => {
    store.setGetter('getCommunitiesActiveStop', 'collection:s1')

    const wrapper = await mountOn()

    expect(wrapper.find('.activeStopName').text()).toBe('Music')
  })

  it.each([
    ['the subscriptions page', '/subscriptions'],
    ['the Sources page', '/sources'],
  ])('leaves the profile selector on %s', async (_page, path) => {
    const wrapper = await mountOn(path)

    expect(wrapper.findComponent(FtProfileSelector).exists()).toBe(true)
    expect(wrapper.findComponent(CommunitiesCollectionSwitcher).exists()).toBe(false)
  })

  it('hides the triangles when the ring has one stop', async () => {
    store.setGetter('getCommunitySources', [])
    store.setGetter('getCommunitiesCollections', [])

    const wrapper = await mountOn()

    expect(wrapper.find('.zapButton').exists()).toBe(false)
  })

  it('opens the list of stops from its button, titled Collection Select and naming every stop in ring order', async () => {
    const wrapper = await mountOn()

    expect(wrapper.find('.stopList').isVisible()).toBe(false)
    expect(wrapper.find('.stopButton').attributes('aria-expanded')).toBe('false')

    await wrapper.find('.stopButton').trigger('click')

    expect(wrapper.find('.stopList').isVisible()).toBe(true)
    expect(wrapper.find('.stopButton').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.stopListTitle').text()).toBe('Collection Select')
    expect(wrapper.findAll('.stop .stopName').map(name => name.text())).toEqual(['All sources', 'Music', 'Beta'])
    expect(wrapper.findAll('.stop').map(stop => stop.attributes('aria-selected'))).toEqual(['true', 'false', 'false'])
  })

  it('goes to the stop picked from the list, and closes the list', async () => {
    const wrapper = await mountOn()
    store.dispatched.length = 0
    await wrapper.find('.stopButton').trigger('click')

    await wrapper.findAll('.stop')[1].trigger('click')

    expect(store.dispatched).toEqual([{ type: 'updateCommunitiesActiveStop', payload: 'collection:s1' }])
    expect(wrapper.find('.stopList').isVisible()).toBe(false)
  })

  it('closes the list on Escape', async () => {
    const wrapper = await mountOn()
    await wrapper.find('.stopButton').trigger('click')
    await flushPromises()
    expect(wrapper.find('.stopList').isVisible()).toBe(true)

    await wrapper.find('.stopList').trigger('keydown', { key: 'Escape' })
    await flushPromises()

    expect(wrapper.find('.stopList').isVisible()).toBe(false)
  })

  it('zaps to the stop before and the stop after, wrapping around at the ends', async () => {
    const wrapper = await mountOn()
    store.dispatched.length = 0

    // From All sources, the first stop: back to the last, forward to the second
    await wrapper.find('.zapButton.previous').trigger('click')
    await wrapper.find('.zapButton.next').trigger('click')

    store.setGetter('getCommunitiesActiveStop', 'source:b')
    await flushPromises()

    // From the last stop: forward to the first, All sources, whose id is ''
    await wrapper.find('.zapButton.next').trigger('click')

    expect(store.dispatched).toEqual([
      { type: 'updateCommunitiesActiveStop', payload: 'source:b' },
      { type: 'updateCommunitiesActiveStop', payload: 'collection:s1' },
      { type: 'updateCommunitiesActiveStop', payload: '' },
    ])
  })

  // A source's page is filtered by its source, so the same widget steps
  // sources there, as the keys on that page do
  describe('on a source\'s page', () => {
    const CAROL = { _id: 'c', kind: 'lemmy', name: 'carol@b.example' }

    beforeEach(() => {
      // Stored out of name order, and with a collection that must not matter
      store.setGetter('getCommunitySources', [CAROL, BETA, ALPHA])
    })

    it('shows the source the page is on, and a title for the list of sources', async () => {
      const wrapper = await mountOn('/sources/b')

      expect(wrapper.find('.activeStopName').text()).toBe('Beta')

      await wrapper.find('.stopButton').trigger('click')

      expect(wrapper.find('.stopListTitle').text()).toBe('Source Select')
      expect(wrapper.find('.stopButton').attributes('title')).toBe('Choose a source')
    })

    it('lists the followed sources in name order, the page\'s own marked', async () => {
      const wrapper = await mountOn('/sources/b')
      await wrapper.find('.stopButton').trigger('click')

      expect(wrapper.findAll('.stop .stopName').map(name => name.text())).toEqual(['Alpha', 'Beta', 'carol@b.example'])
      expect(wrapper.findAll('.stop').map(stop => stop.attributes('aria-selected'))).toEqual(['false', 'true', 'false'])
    })

    it('goes to the source picked from the list, and closes it, writing no collection', async () => {
      const wrapper = await mountOn('/sources/b')
      store.dispatched.length = 0
      await wrapper.find('.stopButton').trigger('click')

      await wrapper.findAll('.stop')[2].trigger('click')
      await flushPromises()

      expect(wrapper.vm.$router.currentRoute.value.name).toBe('communitySource')
      expect(wrapper.vm.$router.currentRoute.value.params.sourceId).toBe('c')
      expect(wrapper.find('.stopList').isVisible()).toBe(false)
      expect(store.dispatched.some(call => call.type === 'updateCommunitiesActiveStop')).toBe(false)
    })

    // The keys on that page do the same from the same state (CommunitySource.test.js), and the
    // two are meant to agree: a change to either call site should fail one of them
    it('shows no name and steps from the edge it is stepped towards when the source in the route is no longer followed', async () => {
      const wrapper = await mountOn('/sources/gone')
      const router = wrapper.vm.$router
      const sourceId = () => router.currentRoute.value.params.sourceId

      expect(wrapper.find('.activeStopName').text()).toBe('')

      await wrapper.find('.zapButton.next').trigger('click')
      await flushPromises()
      expect(sourceId()).toBe('a')

      await router.push('/sources/gone')
      await flushPromises()
      await wrapper.find('.zapButton.previous').trigger('click')
      await flushPromises()
      expect(sourceId()).toBe('c')
    })

    it('steps to the source before and after, wrapping at the ends', async () => {
      const wrapper = await mountOn('/sources/a')
      const router = wrapper.vm.$router
      const sourceId = () => router.currentRoute.value.params.sourceId

      // From the first by name: back to the last
      await wrapper.find('.zapButton.previous').trigger('click')
      await flushPromises()
      expect(sourceId()).toBe('c')
      expect(wrapper.find('.activeStopName').text()).toBe('carol@b.example')

      // From the last: forward to the first, then on to the second
      await wrapper.find('.zapButton.next').trigger('click')
      await flushPromises()
      expect(sourceId()).toBe('a')

      await wrapper.find('.zapButton.next').trigger('click')
      await flushPromises()
      expect(sourceId()).toBe('b')
    })
  })
})
