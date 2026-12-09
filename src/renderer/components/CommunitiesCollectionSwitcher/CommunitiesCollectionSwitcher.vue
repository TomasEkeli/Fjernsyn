<template>
  <div class="collectionSwitcher">
    <div class="switcher">
      <button
        v-if="previousStop"
        type="button"
        class="zapButton previous"
        :title="previousStopTitle"
        :aria-label="previousStopTitle"
        @click="zapTo(previousStop)"
      />
      <button
        ref="listButton"
        type="button"
        class="stopButton"
        :title="listButtonTitle"
        :aria-label="listButtonTitle"
        :aria-expanded="stopListShown"
        :aria-controls="id + 'list'"
        @click="toggleStopList"
        @mousedown="handleButtonMouseDown"
      >
        <FontAwesomeIcon
          :icon="['fas', 'list']"
          fixed-width
        />
      </button>
      <button
        v-if="nextStop"
        type="button"
        class="zapButton next"
        :title="nextStopTitle"
        :aria-label="nextStopTitle"
        @click="zapTo(nextStop)"
      />
      <span
        class="activeStopName"
        dir="auto"
        :title="activeStopName"
      >
        {{ activeStopName }}
      </span>
    </div>
    <FtCard
      v-show="stopListShown"
      :id="id + 'list'"
      ref="stopListRef"
      class="stopList"
      tabindex="-1"
      @focusout="handleStopListFocusOut"
      @keydown.esc.stop="handleStopListEscape"
    >
      <h3
        :id="id + 'title'"
        class="stopListTitle"
      >
        {{ onSourcePage ? $t('Communities.Source Select') : $t('Communities.Stop Select') }}
      </h3>
      <div
        class="stopWrapper"
        role="listbox"
        :aria-labelledby="id + 'title'"
      >
        <div
          v-for="(stop, index) in stops"
          :key="stop._id"
          class="stop"
          :aria-selected="stop._id === activeId"
          tabindex="0"
          role="option"
          :data-stop-index="index"
          @click="pickStop"
          @keydown.enter.prevent="pickStop"
        >
          <p
            class="stopName"
            dir="auto"
          >
            {{ stopName(stop) }}
          </p>
        </div>
      </div>
    </FtCard>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'

import FtCard from '../ft-card/ft-card.vue'

import store from '../../store/index'

import { sourcesByName, neighbourSource, sourcePageLocation } from '../../helpers/communities/sourceChips'
import { activeStop, neighbourStop, sourceStops } from '../../helpers/communities/sourceCollections'

/**
 * The switcher of Communities, in the top bar where the profile selector sits
 * elsewhere. Shaped after FtProfileSelector, a triangle either side of the
 * button that opens the list and the active item's name beneath, but its own
 * component: the items are not profiles, and have no colour or picture.
 *
 * It steps whatever the page is filtered by, as ctrl+left and ctrl+right do.
 * On Communities that is a collection: the ring is All sources, each
 * collection, then each source in none (helpers/communities/sourceCollections.js),
 * and the choice is kept in the `communitiesActiveStop` setting. On a source's
 * page it is that source: the ring is the followed sources by name, the active
 * one is the source in the route, and a choice goes to that source's page,
 * where the keys there go too (helpers/communities/sourceChips.js,
 * `neighbourSource`). Each ring has one answer to which item is next, shared
 * with the keys of its page (`neighbourStop` for the collection ring). With one item on the ring there is nowhere to zap, and
 * no triangles.
 */

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const id = useId()

const stopListShown = ref(false)
let mouseDownOnButton = false

const onSourcePage = computed(() => route.name === 'communitySource')

/** @type {import('vue').ComputedRef<import('../../helpers/communities/sourceCollections').Stop[]>} */
const collectionStops = computed(() => sourceStops(store.getters.getCommunitySources, store.getters.getCommunitiesCollections))

/**
 * What the list shows and the triangles step through. The sources on a
 * source's page are not stops of the collection ring, but have the same
 * `_id` and `name` the list and the triangles need.
 *
 * @type {import('vue').ComputedRef<{ _id: string, kind?: string, name: string }[]>}
 */
const stops = computed(() => onSourcePage.value
  ? sourcesByName(store.getters.getCommunitySources)
  : collectionStops.value)

/** @type {import('vue').ComputedRef<string>} */
const activeId = computed(() => onSourcePage.value
  ? String(route.params.sourceId)
  : activeStop(collectionStops.value, store.getters.getCommunitiesActiveStop)._id)

const previousStop = computed(() => neighbourOf(-1))
const nextStop = computed(() => neighbourOf(1))

/**
 * @param {1 | -1} step
 */
function neighbourOf(step) {
  return onSourcePage.value
    ? neighbourSource(store.getters.getCommunitySources, activeId.value, step)
    : neighbourStop(store.getters.getCommunitySources, store.getters.getCommunitiesCollections, store.getters.getCommunitiesActiveStop, step)
}

/**
 * @param {{ kind?: string, name: string }} stop
 */
function stopName(stop) {
  return !onSourcePage.value && stop.kind === 'all' ? t('Communities.All Sources') : stop.name
}

const previousStopTitle = computed(() => previousStop.value
  ? t('Communities.Previous Stop: {stop}', { stop: stopName(previousStop.value) })
  : '')
const nextStopTitle = computed(() => nextStop.value
  ? t('Communities.Next Stop: {stop}', { stop: stopName(nextStop.value) })
  : '')

// A source's page whose source is no longer followed has no name to show
const listButtonTitle = computed(() => onSourcePage.value
  ? t('Communities.Toggle Source List')
  : t('Communities.Toggle Stop List'))

const activeStopName = computed(() => {
  const active = stops.value.find(stop => stop._id === activeId.value)
  return active ? stopName(active) : ''
})

/**
 * @param {{ _id: string }} stop
 */
function zapTo(stop) {
  if (onSourcePage.value) {
    router.push(sourcePageLocation(stop._id))
    return
  }

  store.dispatch('updateCommunitiesActiveStop', stop._id).catch((error) => {
    console.error('Communities: could not keep the stop', error)
  })
}

const stopListRef = useTemplateRef('stopListRef')

function toggleStopList() {
  stopListShown.value = !stopListShown.value

  if (stopListShown.value) {
    // wait until the list is visible, then focus it so that it hides when it loses focus
    nextTick(() => {
      stopListRef.value?.$el?.focus()
    })
  }
}

function handleButtonMouseDown() {
  if (stopListShown.value) {
    mouseDownOnButton = true
  }
}

function handleStopListFocusOut() {
  if (mouseDownOnButton) {
    mouseDownOnButton = false
  } else if (!stopListRef.value?.$el.matches(':focus-within')) {
    stopListShown.value = false
  }
}

const listButton = useTemplateRef('listButton')

function handleStopListEscape() {
  listButton.value?.focus()
  // handleStopListFocusOut will hide the list for us
}

/**
 * @param {MouseEvent | KeyboardEvent} event
 */
function pickStop(event) {
  const stop = stops.value[Number(event.currentTarget.dataset.stopIndex)]

  if (stop && stop._id !== activeId.value) {
    zapTo(stop)
  }

  stopListShown.value = false
}
</script>

<style scoped src="./CommunitiesCollectionSwitcher.css" />
