import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import store from '../../store/index'
import { readFileWithPicker, showToast, writeFileWithPicker } from '../../helpers/utils'
import { SHIPPED_COLLECTIONS } from '../../helpers/communities/shippedCollections'
import { mountWithApp } from '../../testing/mount'
import { createTestRouter } from '../../testing/router'
import FtInput from '../../components/FtInput/FtInput.vue'
import FtPrompt from '../../components/FtPrompt/FtPrompt.vue'
import Sources from './Sources.vue'

vi.mock('../../store/index', async () => {
  const { createFakeStore } = await import('../../testing/store')
  return {
    default: createFakeStore({
      getters: {
        getCommunitiesReady: true,
        getCommunitiesGrabFailed: false,
        getCommunitySources: [],
        getCommunityShares: [],
        getCommunitiesCollections: [],
        getCommunitiesCollectionsHidden: {},
        getCommunitiesActiveStop: '',
      },
    }),
  }
})

vi.mock('../../helpers/utils', () => ({
  showToast: vi.fn(),
  getTodayDateStrLocalTimezone: () => '2026-11-01',
  readFileWithPicker: vi.fn(),
  writeFileWithPicker: vi.fn(async () => true),
}))

const HACKERTUBE = { _id: 'hackertube', kind: 'hackertube', url: 'https://hackertube.org', name: 'HackerTube' }
const MEALTIME = { _id: 'lemmy:mealtimevideos@lemmy.cafe', kind: 'lemmy', url: 'https://lemmy.cafe/c/mealtimevideos', name: 'mealtimevideos@lemmy.cafe' }

/**
 * @param {{ _id: string }} source
 * @param {string} videoId
 */
function share(source, videoId) {
  return { _id: `${source._id}|${videoId}`, sourceId: source._id, videoId }
}

/**
 * The store's answer to a follow, as `followCommunitySourceByUrl` gives it
 *
 * @param {object | Error} answer
 */
function answerFollow(answer) {
  const dispatch = vi.fn(async (type, payload) => {
    // The field asks the store whether its text is a YouTube link, for its icon
    if (type === 'getYoutubeUrlInfo') { return { urlType: 'invalid_url' } }
    store.dispatched.push({ type, payload })
    if (type !== 'followCommunitySourceByUrl') { return undefined }
    if (answer instanceof Error) { throw answer }
    return answer
  })
  store.dispatch = dispatch
}

async function mountSources() {
  const router = createTestRouter([
    { path: '/sources', name: 'sources' },
    { path: '/sources/:sourceId', name: 'communitySource' },
  ])
  await router.push('/sources')

  const wrapper = mountWithApp(Sources, { store, router, attachTo: document.body })
  await flushPromises()
  return wrapper
}

/**
 * Pastes the text given into the field and follows it, as Enter would
 *
 * @param {import('@vue/test-utils').VueWrapper} wrapper
 * @param {string} text
 */
async function paste(wrapper, text) {
  const input = wrapper.findComponent(FtInput)
  input.vm.$emit('input', text)
  input.vm.$emit('click', text)
  await flushPromises()
}

/** What the page dispatched to follow by address, apart from following the starter set */
const follows = () => store.dispatched.filter(({ type }) => type === 'followCommunitySourceByUrl')

enableAutoUnmount(afterEach)

const originalDispatch = store.dispatch

describe('the Sources page', () => {
  // Where a prompt opens, as in the app
  let app

  beforeEach(() => {
    app = document.createElement('div')
    app.classList.add('app')
    document.body.appendChild(app)
    store.dispatch = originalDispatch
    store.dispatched.length = 0
    store.setGetter('getCommunitiesReady', true)
    store.setGetter('getCommunitiesGrabFailed', false)
    store.setGetter('getCommunitySources', [MEALTIME, HACKERTUBE])
    store.setGetter('getCommunityShares', [share(HACKERTUBE, 'aaaaaaaaaaa'), share(HACKERTUBE, 'bbbbbbbbbbb'), share(MEALTIME, 'aaaaaaaaaaa')])
    store.setGetter('getCommunitiesCollections', [])
    store.setGetter('getCommunitiesCollectionsHidden', {})
    store.setGetter('getCommunitiesActiveStop', '')
    vi.mocked(showToast).mockClear()
  })

  afterEach(() => {
    app.remove()
  })

  it('lists every followed source by name, with what kind of place it is, its instance and how many videos, each opening its own page', async () => {
    const wrapper = await mountSources()

    const rows = wrapper.findAll('.source')
    expect(rows.map(row => row.find('.sourceName').text())).toEqual(['HackerTube', 'mealtimevideos@lemmy.cafe'])
    const about = row => row.findAll('.sourceAbout span').map(part => part.text())
    expect(about(rows[1])).toEqual(['Lemmy community', 'lemmy.cafe', '1 video'])
    expect(about(rows[0])).toEqual(['HackerTube', 'hackertube.org', '2 videos'])
    expect(rows[1].find('a').attributes('href')).toBe('/sources/lemmy:mealtimevideos@lemmy.cafe')
  })

  it('says when nothing is followed', async () => {
    store.setGetter('getCommunitySources', [])

    const wrapper = await mountSources()

    expect(wrapper.find('.message').text()).toBe('No source is followed.')
  })

  it('says how to write an address before anything is pasted', async () => {
    const wrapper = await mountSources()

    expect(wrapper.find('.followStatus').text()).toContain('!mealtimevideos@lemmy.cafe')
  })

  it('follows a pasted address, says so, and empties the field', async () => {
    answerFollow({ outcome: 'followed', source: { _id: 'lemmy:documentaries@lemmy.cafe', name: 'documentaries@lemmy.cafe' } })
    const wrapper = await mountSources()

    await paste(wrapper, 'https://lemmy.world/c/documentaries@lemmy.cafe')

    expect(follows()).toEqual([{ type: 'followCommunitySourceByUrl', payload: 'https://lemmy.world/c/documentaries@lemmy.cafe' }])
    expect(wrapper.find('.followStatus').text()).toBe('Following documentaries@lemmy.cafe.')
    expect(wrapper.find('.followStatus').classes()).not.toContain('refused')
    expect(wrapper.findComponent(FtInput).props('value')).toBe('')
  })

  it('says why an address was refused, and keeps it in the field', async () => {
    const cases = [
      [{ outcome: 'no-feed', source: { name: 'solarpunk@slrpnk.net' } }, 'solarpunk@slrpnk.net cannot be followed yet: its instance does not serve a feed Fjernsyn can read.'],
      [{ outcome: 'unreachable', source: { name: 'videos@down.example' } }, 'videos@down.example could not be reached. Check the address, or try again later.'],
      [{ outcome: 'unrecognised' }, 'Fjernsyn cannot follow this address yet. It follows HackerTube and Lemmy communities.'],
      [{ outcome: 'unavailable' }, 'The followed sources could not be read.'],
      [new Error('locked'), 'Something went wrong while following it.'],
    ]

    vi.spyOn(console, 'error').mockImplementation(() => {})

    for (const [answer, said] of cases) {
      answerFollow(answer)
      const wrapper = await mountSources()

      await paste(wrapper, 'https://slrpnk.net/c/solarpunk')

      expect(wrapper.find('.followStatus').text(), said).toBe(said)
      expect(wrapper.find('.followStatus').classes()).toContain('refused')
      expect(wrapper.findComponent(FtInput).props('value')).toBe('https://slrpnk.net/c/solarpunk')
      wrapper.unmount()
    }
  })

  it('follows what is typed into the field on Enter, and puts the cursor back in the field', async () => {
    answerFollow({ outcome: 'no-feed', source: { name: 'solarpunk@slrpnk.net' } })
    const wrapper = await mountSources()
    const input = wrapper.find('.followInput input')

    await input.setValue('https://slrpnk.net/c/solarpunk')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(follows()).toEqual([{ type: 'followCommunitySourceByUrl', payload: 'https://slrpnk.net/c/solarpunk' }])
    expect(document.activeElement).toBe(input.element)
  })

  it('says a source is followed already', async () => {
    answerFollow({ outcome: 'followed-already', source: MEALTIME })
    const wrapper = await mountSources()

    await paste(wrapper, '!mealtimevideos@lemmy.cafe')

    expect(wrapper.find('.followStatus').text()).toBe('mealtimevideos@lemmy.cafe is followed already.')
  })

  it('follows nothing before the datastore is read, or after it could not be', async () => {
    for (const [getter, value] of [['getCommunitiesReady', false], ['getCommunitiesGrabFailed', true]]) {
      store.setGetter(getter, value)
      const wrapper = await mountSources()

      expect(wrapper.findComponent(FtInput).props('disabled'), getter).toBe(true)
      await paste(wrapper, 'https://lemmy.cafe/c/mealtimevideos')
      expect(follows(), getter).toEqual([])

      wrapper.unmount()
      store.setGetter(getter, getter === 'getCommunitiesReady')
    }
  })

  it('follows the starter set once the datastore is read, and loads nothing, as a first run does on a wall', async () => {
    store.setGetter('getCommunitiesReady', false)
    const wrapper = await mountSources()
    const opens = () => store.dispatched.filter(({ type }) => type === 'applyCommunitiesStarterSet')

    expect(opens()).toEqual([])

    store.setGetter('getCommunitiesReady', true)
    await flushPromises()
    expect(opens()).toHaveLength(1)

    // Once only, whatever changes after
    store.setGetter('getCommunitySources', [HACKERTUBE])
    await flushPromises()
    expect(opens()).toHaveLength(1)
    // No bundle load from here: HackerTube's videos come with the first wall
    expect(store.dispatched.filter(({ type }) => type === 'openCommunities')).toEqual([])
    wrapper.unmount()
  })

  it('names the source each unfollow button unfollows, for a screen reader and on hover', async () => {
    const wrapper = await mountSources()

    const button = wrapper.findAll('.source')[1].find('.unfollowButton')
    expect(button.attributes('aria-label')).toBe('Unfollow mealtimevideos@lemmy.cafe')
    expect(button.attributes('title')).toBe('Unfollow mealtimevideos@lemmy.cafe')
  })

  it('unfollows a source once the prompt is answered, and not when it is cancelled', async () => {
    const wrapper = await mountSources()

    await wrapper.findAll('.source')[1].find('.unfollowButton').trigger('click')
    const prompt = wrapper.findComponent(FtPrompt)
    expect(prompt.props('label')).toBe('Unfollow mealtimevideos@lemmy.cafe?')

    // What the prompt itself dispatches is not the page's
    const unfollowed = () => store.dispatched.filter(({ type }) => type === 'unfollowCommunitySource')

    prompt.vm.$emit('click', 'cancel')
    await flushPromises()
    expect(unfollowed()).toEqual([])
    expect(wrapper.findComponent(FtPrompt).exists()).toBe(false)

    await wrapper.findAll('.source')[1].find('.unfollowButton').trigger('click')
    wrapper.findComponent(FtPrompt).vm.$emit('click', 'unfollow')
    await flushPromises()

    expect(unfollowed()).toEqual([{ type: 'unfollowCommunitySource', payload: MEALTIME._id }])
    expect(showToast).toHaveBeenCalledWith('Unfollowed mealtimevideos@lemmy.cafe')
  })

  describe('collections', () => {
    const lemmy = (id, name) => ({ _id: id, kind: 'lemmy', url: `https://lemmy.cafe/c/${name.toLowerCase()}`, name })
    const SOURCES = [lemmy('c', 'Gamma'), lemmy('a', 'Alpha'), lemmy('b', 'Beta')]
    const MUSIC = { id: 's1', name: 'Music', sourceIds: ['a', 'b'] }
    const TALKS = { id: 's2', name: 'Talks', sourceIds: ['c'] }

    /** What the page dispatched to the collections settings and the active stop, in order */
    const written = () => store.dispatched.filter(({ type }) => /^updateCommunities(Collections|CollectionsHidden|ActiveStop)$/.test(type))

    const collectionRows = wrapper => wrapper.findAll('.collection')

    /**
     * Types into an input of the page and confirms it, as Enter would
     *
     * @param {import('@vue/test-utils').VueWrapper} input
     * @param {string} text
     */
    async function submit(input, text) {
      input.vm.$emit('input', text)
      input.vm.$emit('click', text)
      await flushPromises()
    }

    beforeEach(() => {
      store.setGetter('getCommunitySources', SOURCES)
      store.setGetter('getCommunitiesCollections', [MUSIC, TALKS])
      vi.spyOn(crypto, 'randomUUID').mockReturnValue('00000000-0000-4000-8000-000000000001')
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('makes a collection from the name typed', async () => {
      store.setGetter('getCommunitiesCollections', [MUSIC])
      const wrapper = await mountSources()

      await submit(wrapper.find('.newCollection').findComponent(FtInput), '  Films ')

      expect(written()).toEqual([
        { type: 'updateCommunitiesCollections', payload: [MUSIC, { id: '00000000-0000-4000-8000-000000000001', name: 'Films', sourceIds: [] }] },
      ])
    })

    // A collection id is a field name in `communitiesCollectionsHidden`, which the settings
    // store refuses with a dot in it or a dollar sign first
    it('makes only collection ids that the settings store can hold as a field name', async () => {
      const storable = id => !id.includes('.') && !id.startsWith('$')
      vi.mocked(crypto.randomUUID).mockRestore()
      store.setGetter('getCommunitiesCollections', [])
      const wrapper = await mountSources()

      await submit(wrapper.find('.newCollection').findComponent(FtInput), 'Films')

      const [{ payload }] = written()
      expect(payload).toHaveLength(1)
      expect(storable(payload[0].id)).toBe(true)
      expect(SHIPPED_COLLECTIONS.map(collection => collection.id).filter(id => !storable(id))).toEqual([])
      expect(SHIPPED_COLLECTIONS).toHaveLength(4)
    })

    it('makes no collection from a name that is empty or only spaces, and says why', async () => {
      const wrapper = await mountSources()

      const notice = wrapper.find('.newCollection .collectionNotice')
      expect(notice.text()).toBe('')

      await submit(wrapper.find('.newCollection').findComponent(FtInput), '   ')
      expect(notice.text()).toBe('A collection needs a name.')
      expect(notice.attributes('role')).toBe('status')
      // Beside its own field, and not the follow field's line at the top
      expect(wrapper.find('.followStatus').text()).not.toBe('A collection needs a name.')

      await submit(wrapper.find('.newCollection').findComponent(FtInput), '')

      expect(written()).toEqual([])
    })

    it('lists each collection with its members named, by name', async () => {
      const wrapper = await mountSources()

      const rows = collectionRows(wrapper)
      expect(rows.map(row => row.find('.collectionName').text())).toEqual(['Music', 'Talks'])
      expect(rows.map(row => row.find('.collectionMembers').text())).toEqual(['Alpha, Beta', 'Gamma'])
    })

    it('shows a collection whose members are all unfollowed, and says it is empty', async () => {
      store.setGetter('getCommunitiesCollections', [{ id: 's1', name: 'Music', sourceIds: ['gone'] }, { id: 's2', name: 'New', sourceIds: [] }])
      const wrapper = await mountSources()

      const rows = collectionRows(wrapper)
      expect(rows.map(row => row.find('.collectionName').text())).toEqual(['Music', 'New'])
      expect(rows.map(row => row.find('.collectionMembers').text())).toEqual(['No followed source is in this collection.', 'No followed source is in this collection.'])
    })

    it('edits membership through the checkbox list, over every followed source by name', async () => {
      const wrapper = await mountSources()

      await collectionRows(wrapper)[0].find('.editButton').trigger('click')
      const boxes = wrapper.findAll('.collection input[type="checkbox"]')
      expect(boxes.map(box => box.attributes('value'))).toEqual(['a', 'b', 'c'])
      expect(boxes.map(box => box.element.checked)).toEqual([true, true, false])

      await boxes[2].setValue(true)
      await flushPromises()

      expect(written()).toEqual([{ type: 'updateCommunitiesCollections', payload: [{ ...MUSIC, sourceIds: ['a', 'b', 'c'] }, TALKS] }])
    })

    it('prunes the collection\'s hidden list when a member is taken out, and writes none when nothing in it changes', async () => {
      store.setGetter('getCommunitiesCollectionsHidden', { s2: ['c'], s1: ['b'] })
      const wrapper = await mountSources()

      await collectionRows(wrapper)[0].find('.editButton').trigger('click')
      await wrapper.findAll('.collection input[type="checkbox"]')[1].setValue(false)
      await flushPromises()

      expect(written()).toEqual([
        { type: 'updateCommunitiesCollections', payload: [{ ...MUSIC, sourceIds: ['a'] }, TALKS] },
        { type: 'updateCommunitiesCollectionsHidden', payload: { s1: [], s2: ['c'] } },
      ])

      store.dispatched.length = 0
      await wrapper.findAll('.collection input[type="checkbox"]')[2].setValue(true)
      await flushPromises()

      expect(written().map(({ type }) => type)).toEqual(['updateCommunitiesCollections'])
    })

    it('renames a collection, keeping its id and members, and writes no hidden list', async () => {
      store.setGetter('getCommunitiesCollectionsHidden', { s2: ['c'], s1: ['b'] })
      const wrapper = await mountSources()

      await collectionRows(wrapper)[0].find('.renameButton').trigger('click')
      const input = collectionRows(wrapper)[0].findComponent(FtInput)
      expect(input.props('value')).toBe('Music')
      await submit(input, ' Jazz ')

      expect(written()).toEqual([{ type: 'updateCommunitiesCollections', payload: [{ id: 's1', name: 'Jazz', sourceIds: ['a', 'b'] }, TALKS] }])
      expect(collectionRows(wrapper)[0].findComponent(FtInput).exists()).toBe(false)
    })

    it('does not rename a collection to a blank name, says why, and keeps the field open', async () => {
      const wrapper = await mountSources()

      await collectionRows(wrapper)[0].find('.renameButton').trigger('click')
      await submit(collectionRows(wrapper)[0].findComponent(FtInput), '  ')

      expect(written()).toEqual([])
      const notice = collectionRows(wrapper)[0].find('.collectionNotice')
      expect(notice.text()).toBe('A collection needs a name.')
      expect(notice.attributes('role')).toBe('status')
      expect(collectionRows(wrapper)[1].find('.collectionNotice').text()).toBe('')
      expect(wrapper.find('.newCollection .collectionNotice').text()).toBe('')
      expect(wrapper.find('.followStatus').text()).not.toBe('A collection needs a name.')
      expect(collectionRows(wrapper)[0].findComponent(FtInput).exists()).toBe(true)
    })

    it('puts the cursor in the rename field when it opens, and back on Rename when it closes', async () => {
      const wrapper = await mountSources()
      const rename = collectionRows(wrapper)[0].find('.renameButton')

      await rename.trigger('click')
      await flushPromises()
      expect(document.activeElement).toBe(collectionRows(wrapper)[0].find('.renameInput input').element)

      await submit(collectionRows(wrapper)[0].findComponent(FtInput), 'Jazz')

      expect(collectionRows(wrapper)[0].findComponent(FtInput).exists()).toBe(false)
      expect(document.activeElement).toBe(rename.element)
    })

    it('says on Rename and Edit sources whether what they open is open', async () => {
      const wrapper = await mountSources()
      const row = collectionRows(wrapper)[0]
      const expanded = () => [row.find('.renameButton'), row.find('.editButton')].map(button => button.attributes('aria-expanded'))

      expect(expanded()).toEqual(['false', 'false'])

      await row.find('.renameButton').trigger('click')
      expect(expanded()).toEqual(['true', 'false'])

      await row.find('.editButton').trigger('click')
      expect(expanded()).toEqual(['true', 'true'])

      await row.find('.renameButton').trigger('click')
      await row.find('.editButton').trigger('click')
      expect(expanded()).toEqual(['false', 'false'])
    })

    it('deletes a collection after the prompt, with its hidden entry, and not when it is cancelled', async () => {
      store.setGetter('getCommunitiesCollectionsHidden', { s1: ['b'], s2: ['c'] })
      const wrapper = await mountSources()

      await collectionRows(wrapper)[0].find('.deleteButton').trigger('click')
      expect(wrapper.findComponent(FtPrompt).props('label')).toBe('Delete Music?')

      wrapper.findComponent(FtPrompt).vm.$emit('click', 'cancel')
      await flushPromises()
      expect(written()).toEqual([])
      expect(wrapper.findComponent(FtPrompt).exists()).toBe(false)

      await collectionRows(wrapper)[0].find('.deleteButton').trigger('click')
      wrapper.findComponent(FtPrompt).vm.$emit('click', 'delete')
      await flushPromises()

      expect(written()).toEqual([
        { type: 'updateCommunitiesCollections', payload: [TALKS] },
        { type: 'updateCommunitiesCollectionsHidden', payload: { s2: ['c'] } },
      ])
    })

    it('falls back to All sources when the collection deleted was the stop Communities is on, and leaves the stop otherwise', async () => {
      store.setGetter('getCommunitiesActiveStop', 'collection:s2')
      const wrapper = await mountSources()

      await collectionRows(wrapper)[0].find('.deleteButton').trigger('click')
      wrapper.findComponent(FtPrompt).vm.$emit('click', 'delete')
      await flushPromises()
      expect(written().map(({ type }) => type)).toEqual(['updateCommunitiesCollections'])

      store.dispatched.length = 0
      await collectionRows(wrapper)[1].find('.deleteButton').trigger('click')
      wrapper.findComponent(FtPrompt).vm.$emit('click', 'delete')
      await flushPromises()

      expect(written()).toContainEqual({ type: 'updateCommunitiesActiveStop', payload: '' })
    })
  })

  describe('export and import', () => {
    /** The store's answer to an import, as `importCommunitySources` gives it */
    function answerImport(answer) {
      store.dispatch = vi.fn(async (type, payload) => {
        if (type === 'getYoutubeUrlInfo') { return { urlType: 'invalid_url' } }
        store.dispatched.push({ type, payload })
        return type === 'importCommunitySources' ? answer : undefined
      })
    }

    const imports = () => store.dispatched.filter(({ type }) => type === 'importCommunitySources')

    beforeEach(() => {
      vi.mocked(readFileWithPicker).mockReset()
      vi.mocked(writeFileWithPicker).mockClear()
    })

    it('writes every followed source to a dated OPML file, and says so', async () => {
      const wrapper = await mountSources()

      await wrapper.find('.exportButton').trigger('click')
      await flushPromises()

      const [fileName, content, , mimeType, extension] = vi.mocked(writeFileWithPicker).mock.calls[0]
      expect(fileName).toBe('fjernsyn-sources-2026-11-01.opml')
      expect([mimeType, extension]).toEqual(['application/xml', '.opml'])
      const xmlUrls = [...new DOMParser().parseFromString(content, 'application/xml').querySelectorAll('outline')].map(outline => outline.getAttribute('xmlUrl'))
      expect(xmlUrls).toEqual(['https://lemmy.cafe/feeds/c/mealtimevideos.xml?sort=New&limit=50', 'https://hackertube.org/api/export'])
      expect(showToast).toHaveBeenCalledWith('The followed sources have been exported')
    })

    it('has nothing to export when nothing is followed', async () => {
      store.setGetter('getCommunitySources', [])
      const wrapper = await mountSources()

      expect(wrapper.find('.exportButton').attributes('disabled')).toBeDefined()
    })

    it('follows the feeds of an imported OPML file, and says how many were followed, followed already and refused', async () => {
      answerImport({ outcome: 'imported', followed: 1, followedAlready: 1, refused: 1 })
      vi.mocked(readFileWithPicker).mockResolvedValue({
        filename: 'feeds.opml',
        content: '<opml version="2.0"><body><outline xmlUrl="https://hackertube.org/api/export"/><outline xmlUrl="https://example.org/feed"/></body></opml>',
      })
      const wrapper = await mountSources()

      await wrapper.find('.importButton').trigger('click')
      await flushPromises()

      expect(imports()).toEqual([{ type: 'importCommunitySources', payload: ['https://hackertube.org/api/export', 'https://example.org/feed'] }])
      expect(showToast).toHaveBeenCalledWith('Imported: 1 followed, 1 followed already, 1 not recognised')
    })

    it('says a file that is not OPML is not, and follows nothing; and does nothing when the dialog is cancelled', async () => {
      answerImport({ outcome: 'imported', followed: 0, followedAlready: 0, refused: 0 })
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(readFileWithPicker).mockResolvedValueOnce({ filename: 'feed.xml', content: '<rss version="2.0"><channel/></rss>' })
      const wrapper = await mountSources()

      await wrapper.find('.importButton').trigger('click')
      await flushPromises()

      expect(imports()).toEqual([])
      expect(showToast).toHaveBeenCalledWith('This file is not an OPML file')

      vi.mocked(showToast).mockClear()
      vi.mocked(readFileWithPicker).mockResolvedValueOnce(null)
      await wrapper.find('.importButton').trigger('click')
      await flushPromises()

      expect(imports()).toEqual([])
      expect(showToast).not.toHaveBeenCalled()
    })

    it('imports nothing before the datastore is read', async () => {
      store.setGetter('getCommunitiesReady', false)
      const wrapper = await mountSources()

      expect(wrapper.find('.importButton').attributes('disabled')).toBeDefined()
      expect(wrapper.find('.exportButton').attributes('disabled')).toBeDefined()
    })
  })
})
