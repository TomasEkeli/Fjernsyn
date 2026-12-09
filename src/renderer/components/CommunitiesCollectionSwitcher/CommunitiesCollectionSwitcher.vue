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
        :title="$t('Communities.Toggle Stop List')"
        :aria-label="$t('Communities.Toggle Stop List')"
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
        {{ $t('Communities.Stop Select') }}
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
          :aria-selected="stop._id === active._id"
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
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'

import FtCard from '../ft-card/ft-card.vue'

import store from '../../store/index'

import { activeStop, sourceStops } from '../../helpers/communities/sourceCollections'
import { neighbourProfile } from '../../helpers/profileZapping'

/**
 * The switcher of Communities: which stop of the ring the wall is on, All
 * sources, a collection, or one source in no collection (helpers/communities/sourceCollections.js).
 * Shaped after FtProfileSelector, a triangle either side of the button that
 * opens the list of stops and the active stop's name beneath, but its own
 * component: the stops are not profiles, and have no colour or picture.
 *
 * It reads and writes the `communitiesActiveStop` setting itself. With one
 * stop on the ring, there is nowhere to zap, and no triangles.
 */

const { t } = useI18n()

const id = useId()

const stopListShown = ref(false)
let mouseDownOnButton = false

/** @type {import('vue').ComputedRef<import('../../helpers/communities/sourceCollections').Stop[]>} */
const stops = computed(() => sourceStops(store.getters.getCommunitySources, store.getters.getCommunitiesCollections))

/** @type {import('vue').ComputedRef<import('../../helpers/communities/sourceCollections').Stop>} */
const active = computed(() => activeStop(stops.value, store.getters.getCommunitiesActiveStop))

const previousStop = computed(() => neighbourProfile(stops.value, active.value._id, -1))
const nextStop = computed(() => neighbourProfile(stops.value, active.value._id, 1))

/**
 * @param {import('../../helpers/communities/sourceCollections').Stop} stop
 */
function stopName(stop) {
  return stop.kind === 'all' ? t('Communities.All Sources') : stop.name
}

const previousStopTitle = computed(() => previousStop.value
  ? t('Communities.Previous Stop: {stop}', { stop: stopName(previousStop.value) })
  : '')
const nextStopTitle = computed(() => nextStop.value
  ? t('Communities.Next Stop: {stop}', { stop: stopName(nextStop.value) })
  : '')

const activeStopName = computed(() => stopName(active.value))

/**
 * @param {import('../../helpers/communities/sourceCollections').Stop} stop
 */
function zapTo(stop) {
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

  if (stop && stop._id !== active.value._id) {
    zapTo(stop)
  }

  stopListShown.value = false
}
</script>

<style scoped src="./CommunitiesCollectionSwitcher.css" />
