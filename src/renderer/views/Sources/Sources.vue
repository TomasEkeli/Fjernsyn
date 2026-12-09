<template>
  <div>
    <FtCard class="card">
      <h2>
        {{ $t('Sources.Sources') }}
      </h2>
      <div class="follow">
        <FtInput
          ref="followInput"
          class="followInput"
          :placeholder="$t('Sources.Follow Placeholder')"
          :action-button-label="$t('Sources.Follow')"
          :force-action-button-icon-name="['fas', 'plus']"
          :value="address"
          :disabled="!canFollow"
          :show-label="false"
          @input="address = $event"
          @click="follow"
        />
        <p
          class="followStatus"
          :class="{ refused: status.refused }"
          role="status"
        >
          {{ status.text }}
        </p>
      </div>
      <div class="exchange">
        <FtButton
          class="exportButton"
          :label="$t('Sources.Export')"
          :title="$t('Sources.Export Title')"
          :disabled="!canExport"
          @click="exportSources"
        />
        <FtButton
          class="importButton"
          :label="$t('Sources.Import')"
          :title="$t('Sources.Import Title')"
          :disabled="!canImport"
          @click="importSources"
        />
      </div>
      <section
        class="sets"
        :aria-label="$t('Sources.Sets')"
      >
        <h3>
          {{ $t('Sources.Sets') }}
        </h3>
        <ul
          v-if="setRows.length > 0"
          class="setList"
        >
          <li
            v-for="set in setRows"
            :key="set.id"
            class="set"
          >
            <div class="setHead">
              <div class="setAbout">
                <FtInput
                  v-if="renaming?.id === set.id"
                  ref="renameInput"
                  class="renameInput"
                  :placeholder="$t('Sources.Set Name Placeholder')"
                  :action-button-label="$t('Sources.Rename')"
                  :force-action-button-icon-name="['fas', 'check']"
                  :value="renaming.name"
                  :show-label="false"
                  @input="renaming.name = $event"
                  @click="renameSet(set.id, $event)"
                />
                <span
                  v-else
                  class="setName"
                >{{ set.name }}</span>
                <p
                  class="setNotice"
                  role="status"
                >
                  {{ setNotice.for === set.id ? setNotice.text : '' }}
                </p>
                <span class="setMembers">{{ set.memberNames.length > 0 ? set.memberNames.join(', ') : $t('Sources.Set Empty') }}</span>
              </div>
              <div
                class="setActions"
                role="group"
                :aria-label="set.name"
              >
                <FtButton
                  :ref="button => keepRenameButton(set.id, button)"
                  class="renameButton"
                  :label="$t('Sources.Rename')"
                  :aria-expanded="renaming?.id === set.id"
                  :disabled="!ready"
                  @click="toggleRename(set)"
                />
                <FtButton
                  class="editButton"
                  :label="$t('Sources.Edit Members')"
                  :aria-expanded="editing === set.id"
                  :disabled="!ready"
                  @click="toggleEdit(set.id)"
                />
                <FtButton
                  class="deleteButton"
                  :label="$t('Sources.Delete Set')"
                  :disabled="!ready"
                  @click="deleteAsked = set"
                />
              </div>
            </div>
            <FtCheckboxList
              v-if="editing === set.id"
              class="setMembersEdit"
              :title="$t('Sources.Set Members', { name: set.name })"
              :labels="sources.map(source => source.name)"
              :values="sources.map(source => source._id)"
              :model-value="set.memberIds"
              @update:model-value="setMembers(set.id, $event)"
            />
          </li>
        </ul>
        <div class="newSet">
          <FtInput
            class="newSetInput"
            :placeholder="$t('Sources.Set Name Placeholder')"
            :action-button-label="$t('Sources.New Set')"
            :force-action-button-icon-name="['fas', 'plus']"
            :value="newSetName"
            :disabled="!ready"
            :show-label="false"
            @input="newSetName = $event"
            @click="makeSet"
          />
          <p
            class="setNotice"
            role="status"
          >
            {{ setNotice.for === NEW_SET ? setNotice.text : '' }}
          </p>
        </div>
      </section>
      <FtLoader
        v-if="!ready"
      />
      <p
        v-else-if="sources.length === 0"
        class="message"
      >
        {{ grabFailed ? $t('Sources.Read Failed') : $t('Sources.Nothing Followed') }}
      </p>
      <ul
        v-else
        class="sources"
      >
        <li
          v-for="source in sources"
          :key="source._id"
          class="source"
        >
          <RouterLink
            class="sourceLink"
            :to="{ name: 'communitySource', params: { sourceId: source._id } }"
          >
            <span class="sourceName">{{ source.name }}</span>
            <span class="sourceAbout">
              <span>{{ source.kindLabel }}</span>
              <span>{{ source.instance }}</span>
              <span>{{ $t('Sources.Videos', { count: source.videoCount }, source.videoCount) }}</span>
            </span>
          </RouterLink>
          <FtButton
            class="unfollowButton"
            :label="$t('Sources.Unfollow')"
            :aria-label="$t('Sources.Unfollow Source', { name: source.name })"
            :title="$t('Sources.Unfollow Source', { name: source.name })"
            :disabled="unfollowing !== null"
            @click="unfollowAsked = source"
          />
        </li>
      </ul>
    </FtCard>
    <FtPrompt
      v-if="unfollowAsked !== null"
      :label="$t('Sources.Unfollow Prompt', { name: unfollowAsked.name })"
      :extra-labels="[$t('Sources.Unfollow Prompt Detail')]"
      :option-names="[$t('Sources.Unfollow'), $t('Cancel')]"
      :option-values="['unfollow', 'cancel']"
      :is-first-option-destructive="true"
      @click="handleUnfollowPrompt"
    />
    <FtPrompt
      v-if="deleteAsked !== null"
      :label="$t('Sources.Delete Set Prompt', { name: deleteAsked.name })"
      :option-names="[$t('Sources.Delete Set'), $t('Cancel')]"
      :option-values="['delete', 'cancel']"
      :is-first-option-destructive="true"
      @click="handleDeletePrompt"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import FtButton from '../../components/FtButton/FtButton.vue'
import FtCard from '../../components/ft-card/ft-card.vue'
import FtCheckboxList from '../../components/FtCheckboxList/FtCheckboxList.vue'
import FtInput from '../../components/FtInput/FtInput.vue'
import FtLoader from '../../components/FtLoader/FtLoader.vue'
import FtPrompt from '../../components/FtPrompt/FtPrompt.vue'

import store from '../../store/index'

import { opmlFeedUrls, sourcesOpml } from '../../helpers/communities/opml'
import { setsChanged, setsHiddenChanged } from '../../helpers/communities/setsChanged'
import { sourceInstance, sourceKindLabel } from '../../helpers/communities/sourceLabels'
import { sourcesByName } from '../../helpers/communities/sourceChips'
import { ALL_STOP_ID, readSets, setsHiddenForMembers, sourceStops } from '../../helpers/communities/sourceSets'
import { getTodayDateStrLocalTimezone, readFileWithPicker, showToast, writeFileWithPicker } from '../../helpers/utils'

/**
 * Sources: the places Communities follows, as the Channels page lists the
 * channels subscribed to, without its profiles.
 *
 * A source is followed by pasting its address: each source kind is asked in
 * turn whether it recognises it, and the source is then asked once for what
 * it shares before it is followed (`helpers/communities/follow.js`), so that
 * an instance serving no feed, or none that can be read, is refused at once
 * rather than followed and failing on every refresh. Its videos are kept as
 * soon as it is followed. Unfollowing, after a prompt, takes its videos off
 * Communities; a feed lists only the latest posts, so following it again does
 * not bring the older ones back.
 *
 * Each source opens its own page (`views/CommunitySource`).
 *
 * Above the list are the sets: named groups of the followed sources, which
 * the switcher on Communities reads as stops (`helpers/communities/sourceSets.js`).
 * A set is made by typing a name, renamed, given its members by ticking
 * sources, and deleted after a prompt. A source can be in several sets, and a
 * set can hold none. A blank name is refused. Unfollowing a source takes it
 * out of every set, in the store. Each set keeps its own pill states, so a
 * membership write cuts them to the members left, and deleting a set drops
 * its entry and puts Communities back on All sources if it was on that set.
 *
 * The followed sources export as an OPML file, and an OPML file imports,
 * following every source in it a kind recognises and is not followed
 * already, without asking any of them first (`helpers/communities/opml.js`,
 * the store's `importCommunitySources`).
 *
 * Visiting it follows the starter set on a first run, and nothing more: the
 * list is what Communities will follow from the start, and a starter source
 * can be unfollowed before any wall is opened. Their videos come with the
 * first wall opened (HackerTube's from the bundle, the communities' from its
 * refresh), so until then each shows none here.
 */

const { t } = useI18n()

/** @type {import('vue').ComputedRef<boolean>} */
const ready = computed(() => store.getters.getCommunitiesReady)

// Once the datastore is read: before, what is held says nothing of what is followed
let applied = false
watch(ready, (isReady) => {
  if (!isReady || applied) { return }

  applied = true
  store.dispatch('applyCommunitiesStarterSet').catch(error => console.error('Sources: could not follow the starter set', error))
}, { immediate: true })

/** @type {import('vue').ComputedRef<boolean>} */
const grabFailed = computed(() => store.getters.getCommunitiesGrabFailed)

/**
 * Every followed source, by name, with how it is described and how many of
 * its videos are kept
 */
const sources = computed(() => {
  /** @type {Map<string, number>} */
  const counts = new Map()

  for (const share of store.getters.getCommunityShares) {
    counts.set(share.sourceId, (counts.get(share.sourceId) ?? 0) + 1)
  }

  const rows = store.getters.getCommunitySources
    .map(source => ({
      _id: source._id,
      name: source.name,
      kindLabel: sourceKindLabel(source.kind, t),
      instance: sourceInstance(source),
      videoCount: counts.get(source._id) ?? 0,
    }))

  return sourcesByName(rows)
})

const followInput = useTemplateRef('followInput')

/** What is in the field */
const address = ref('')

/** Whether a follow is under way */
const following = ref(false)

/** @type {import('vue').ComputedRef<boolean>} */
const canFollow = computed(() => ready.value && !grabFailed.value && !following.value)

/**
 * What the line under the field says: how to write an address, what is being
 * done, or how the last follow went; `refused` for a follow that did not
 * happen
 *
 * @type {import('vue').Ref<{ text: string, refused: boolean }>}
 */
const status = ref({ text: t('Sources.Follow Hint'), refused: false })

/**
 * @param {string} text what was pasted, as the field gives it
 */
async function follow(text) {
  if (!canFollow.value || text.trim() === '') { return }

  following.value = true
  status.value = { text: t('Sources.Trying'), refused: false }

  try {
    const followed = await store.dispatch('followCommunitySourceByUrl', text)
    status.value = statusOf(followed)

    if (followed.outcome === 'followed') {
      address.value = ''
    }
  } catch (error) {
    console.error('Sources: could not follow', error)
    status.value = { text: t('Sources.Follow Failed'), refused: true }
  } finally {
    following.value = false
    // Back in the field, once it is no longer disabled, for the next address
    await nextTick()
    followInput.value?.focus()
  }
}

/**
 * @param {{ outcome: string, source?: { name: string } }} followed
 * @returns {{ text: string, refused: boolean }}
 */
function statusOf({ outcome, source }) {
  const name = source?.name ?? ''

  switch (outcome) {
    case 'followed':
      return { text: t('Sources.Followed', { name }), refused: false }
    case 'followed-already':
      return { text: t('Sources.Followed Already', { name }), refused: false }
    case 'no-feed':
      return { text: t('Sources.No Feed', { name }), refused: true }
    case 'unreachable':
      return { text: t('Sources.Unreachable', { name }), refused: true }
    case 'unavailable':
      return { text: t('Sources.Read Failed'), refused: true }
    default:
      return { text: t('Sources.Unrecognised'), refused: true }
  }
}

/** Where the file dialogs open, and which folder they remember */
const OPML_DIRECTORY_ID = 'communities-sources'
const START_IN_DIRECTORY = 'downloads'

/** @type {import('vue').ComputedRef<boolean>} */
const canExport = computed(() => ready.value && !grabFailed.value && sources.value.length > 0)

/** Whether an import is under way */
const importing = ref(false)

/** @type {import('vue').ComputedRef<boolean>} */
const canImport = computed(() => canFollow.value && !importing.value)

async function exportSources() {
  if (!canExport.value) { return }

  try {
    const written = await writeFileWithPicker(
      `fjernsyn-sources-${getTodayDateStrLocalTimezone()}.opml`,
      sourcesOpml(store.getters.getCommunitySources),
      t('Sources.Sources File'),
      'application/xml',
      '.opml',
      OPML_DIRECTORY_ID,
      START_IN_DIRECTORY
    )

    if (written) {
      showToast(t('Sources.Exported'))
    }
  } catch (error) {
    console.error('Sources: could not export', error)
    showToast(t('Sources.Export Failed'))
  }
}

async function importSources() {
  if (!canImport.value) { return }

  importing.value = true

  try {
    const file = await readFileWithPicker(
      t('Sources.Sources File'),
      { 'application/xml': ['.opml', '.xml'] },
      OPML_DIRECTORY_ID,
      START_IN_DIRECTORY
    )

    if (file === null) { return }

    let urls
    try {
      urls = opmlFeedUrls(file.content)
    } catch (error) {
      console.error('Sources: not an OPML file', error)
      showToast(t('Sources.Import Not OPML'))
      return
    }

    const imported = await store.dispatch('importCommunitySources', urls)

    if (imported.outcome === 'imported') {
      const { followed, followedAlready, refused } = imported
      showToast(t('Sources.Imported', { followed, followedAlready, refused }))
    } else {
      showToast(t('Sources.Read Failed'))
    }
  } catch (error) {
    console.error('Sources: could not import', error)
    showToast(t('Sources.Import Failed'))
  } finally {
    importing.value = false
  }
}

/**
 * The sets as the wall reads them
 *
 * @returns {import('../../helpers/communities/sourceSets').SourceSet[]}
 */
function storedSets() {
  return readSets(store.getters.getCommunitiesSets)
}

/**
 * Each set with the followed sources in it, by name. `sourceIds` is all it
 * lists, followed or not: a source not followed yet, from a restored backup,
 * stays in its set until the set is edited by hand.
 */
const setRows = computed(() => storedSets().map(set => ({
  ...set,
  memberIds: sources.value.filter(source => set.sourceIds.includes(source._id)).map(source => source._id),
  memberNames: sources.value.filter(source => set.sourceIds.includes(source._id)).map(source => source.name),
})))

/** What is in the new set's field */
const newSetName = ref('')

/** @type {import('vue').Ref<{ id: string, name: string } | null>} the set being renamed, and the name in its field */
const renaming = ref(null)

/** @type {import('vue').Ref<string | null>} the id of the set whose members are open for editing */
const editing = ref(null)

/** @type {import('vue').Ref<{ id: string, name: string } | null>} the set the prompt asks about */
const deleteAsked = ref(null)

/**
 * Writes the sets, then the off lists cut to what they now hold when that
 * changes them, so that a source taken out of a set and put back comes back
 * with its pill on
 *
 * @param {import('../../helpers/communities/sourceSets').SourceSet[]} next
 * @returns {Promise<boolean>} whether the sets were written
 */
async function writeSets(next) {
  try {
    if (setsChanged(store.getters.getCommunitiesSets, next)) {
      await store.dispatch('updateCommunitiesSets', next)
    }

    const hidden = setsHiddenForMembers(store.getters.getCommunitiesSetsHidden, next)

    if (setsHiddenChanged(store.getters.getCommunitiesSetsHidden, hidden)) {
      await store.dispatch('updateCommunitiesSetsHidden', hidden)
    }

    return true
  } catch (error) {
    console.error('Sources: could not write the sets', error)
    showToast(t('Sources.Sets Failed'))
    return false
  }
}

/** The field a set is renamed in: one at a time, but a list as it is in a loop */
const renameInputs = useTemplateRef('renameInput')

/** @type {Map<string, any>} the Rename button of each set, to give focus back to */
const renameButtons = new Map()

/**
 * @param {string} id
 * @param {any} button null when the button is gone
 */
function keepRenameButton(id, button) {
  if (button === null) {
    renameButtons.delete(id)
  } else {
    renameButtons.set(id, button)
  }
}

/** What stands for the new set's field, where a set's id stands for its rename field */
const NEW_SET = ''

/**
 * What is said beside the field being typed into: the notice sits where the
 * reader is looking, and each field has a status line that is always there,
 * so that a screen reader announces the text when it arrives
 *
 * @type {import('vue').Ref<{ for: string | null, text: string }>}
 */
const setNotice = ref({ for: null, text: '' })

/**
 * A blank name is refused, and quietly otherwise, which looks like a broken
 * button
 *
 * @param {string} field NEW_SET, or the id of the set being renamed
 */
function refuseBlankName(field) {
  setNotice.value = { for: field, text: t('Sources.Set Name Blank') }
}

async function makeSet() {
  const name = newSetName.value.trim()

  if (!ready.value) { return }

  if (name === '') {
    refuseBlankName(NEW_SET)
    return
  }

  setNotice.value = { for: null, text: '' }

  if (await writeSets([...storedSets(), { id: crypto.randomUUID(), name, sourceIds: [] }])) {
    newSetName.value = ''
  }
}

/**
 * @param {{ id: string, name: string }} set
 */
async function toggleRename(set) {
  setNotice.value = { for: null, text: '' }

  if (renaming.value?.id === set.id) {
    renaming.value = null
    return
  }

  renaming.value = { id: set.id, name: set.name }

  // The field is placed before the buttons, so a keyboard user would otherwise
  // have to go back to it
  await nextTick()
  renameInputs.value?.[0]?.focus()
}

/**
 * @param {string} id
 */
function toggleEdit(id) {
  editing.value = editing.value === id ? null : id
}

/**
 * @param {string} id
 * @param {string} text what is in the field
 */
async function renameSet(id, text) {
  const name = text.trim()

  if (name === '') {
    refuseBlankName(id)
    return
  }

  setNotice.value = { for: null, text: '' }

  if (await writeSets(storedSets().map(set => set.id === id ? { ...set, name } : set))) {
    renaming.value = null

    // The field the focus was in is gone, and it would drop to the page
    await nextTick()
    renameButtons.get(id)?.$el.focus()
  }
}

/**
 * @param {string} id
 * @param {string[]} memberIds the followed sources the set now holds
 */
async function setMembers(id, memberIds) {
  const followed = new Set(sources.value.map(source => source._id))

  await writeSets(storedSets().map(set => set.id === id
    ? { ...set, sourceIds: [...memberIds, ...set.sourceIds.filter(sourceId => !followed.has(sourceId))] }
    : set
  ))
}

/**
 * @param {'delete' | 'cancel' | null} answer
 */
async function handleDeletePrompt(answer) {
  const asked = deleteAsked.value
  deleteAsked.value = null

  if (answer !== 'delete' || asked === null) { return }

  const stored = storedSets()
  const stop = sourceStops([], stored).find(candidate => candidate.setId === asked.id)
  const wasActive = stop !== undefined && stop._id === store.getters.getCommunitiesActiveStop

  if (!await writeSets(stored.filter(set => set.id !== asked.id))) { return }

  if (editing.value === asked.id) { editing.value = null }
  if (renaming.value?.id === asked.id) { renaming.value = null }

  if (wasActive) {
    try {
      await store.dispatch('updateCommunitiesActiveStop', ALL_STOP_ID)
    } catch (error) {
      console.error('Sources: could not leave the deleted set\'s stop', error)
    }
  }
}

/** @type {import('vue').Ref<{ _id: string, name: string } | null>} the source the prompt asks about */
const unfollowAsked = ref(null)

/** @type {import('vue').Ref<string | null>} the source being unfollowed */
const unfollowing = ref(null)

/**
 * @param {'unfollow' | 'cancel' | null} answer
 */
async function handleUnfollowPrompt(answer) {
  const source = unfollowAsked.value
  unfollowAsked.value = null

  if (answer !== 'unfollow' || source === null) { return }

  unfollowing.value = source._id

  try {
    await store.dispatch('unfollowCommunitySource', source._id)
    showToast(t('Sources.Unfollowed', { name: source.name }))
  } catch (error) {
    console.error('Sources: could not unfollow', error)
    showToast(t('Sources.Unfollow Failed', { name: source.name }))
  } finally {
    unfollowing.value = null
  }
}
</script>

<style scoped src="./Sources.css" />
