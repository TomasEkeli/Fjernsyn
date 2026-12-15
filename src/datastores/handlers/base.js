import * as db from '../index'

import { mergeChannelPageVideoDetails } from '../../subscriptionVideoDetails'
import { mergeMarkOnlyChannels, parseExcludedChannels } from '../../sponsorBlockExcludedChannels'

class Settings {
  static async find() {
    const currentLocale = await db.settings.findOneAsync({ _id: 'currentLocale' })

    // In FreeTube 0.21.3 and earlier the locales 'en-GB', 'es-AR' and 'nb-NO' had underscores instead of a hyphens
    // This is a one time migration for users that are using one of those locales
    if (currentLocale?.value.includes('_')) {
      await this.upsert('currentLocale', currentLocale.value.replace('_', '-'))
    }

    // In FreeTube 0.22.0 and earlier the external player arguments were displayed in a text box,
    // with the user manually entering `;` to separate the different arguments.
    // This is a one time migration that converts the old string to a JSON array
    const externalPlayerCustomArgs = await db.settings.findOneAsync({ _id: 'externalPlayerCustomArgs' })

    if (externalPlayerCustomArgs && !externalPlayerCustomArgs.value.startsWith('[')) {
      let newValue = '[]'

      if (externalPlayerCustomArgs.value.length > 0) {
        newValue = JSON.stringify(externalPlayerCustomArgs.value.split(';'))
      }

      await this.upsert('externalPlayerCustomArgs', newValue)
    }

    // In FreeTube 0.23.0, the "Enable Theatre Mode by Default" setting was incoporated as an option
    // of the "Default Viewing Mode" setting. This is a one time migration to preserve users'
    // Theater Mode preference through this change.
    const defaultTheatreMode = await db.settings.findOneAsync({ _id: 'defaultTheatreMode' })

    if (defaultTheatreMode) {
      if (defaultTheatreMode.value) {
        await this.upsert('defaultViewingMode', 'theatre')
      }

      await db.settings.removeAsync({ _id: 'defaultTheatreMode' })
    }

    const saveWatchedProgress = await db.settings.findOneAsync({ _id: 'saveWatchedProgress' })
    const watchedProgressSavingMode = await db.settings.findOneAsync({ _id: 'watchedProgressSavingMode' })
    if (saveWatchedProgress && !watchedProgressSavingMode) {
      if (!saveWatchedProgress.value) {
        await this.upsert('watchedProgressSavingMode', 'never')
      }

      await db.settings.removeAsync({ _id: 'saveWatchedProgress' })
    }

    // In FreeTube 0.24.0, the "Screenshot Mode" setting only had two options that were represented as a toggle named "Ask path"
    // This is a one time migration to preserve users' Screenshot prompt preference through this change.
    const screenshotAskPath = await db.settings.findOneAsync({ _id: 'screenshotAskPath' })

    if (screenshotAskPath) {
      await this.upsert('screenshotMode', screenshotAskPath.value ? 'prompt_folder' : 'default_folder')
      await db.settings.removeAsync({ _id: 'screenshotAskPath' })
    }

    // The fork kept its own list of channels SponsorBlock marks but never skips,
    // until upstream added one that does the same. This is a one time migration
    // that carries the fork's entries over to upstream's list and drops its own.
    const sponsorBlockMarkOnlyChannels = await db.settings.findOneAsync({ _id: 'sponsorBlockMarkOnlyChannels' })

    if (sponsorBlockMarkOnlyChannels) {
      const sponsorBlockExcludedChannels = await db.settings.findOneAsync({ _id: 'sponsorBlockExcludedChannels' })

      const merged = mergeMarkOnlyChannels(
        parseExcludedChannels(sponsorBlockExcludedChannels?.value),
        sponsorBlockMarkOnlyChannels.value
      )

      await this.upsert('sponsorBlockExcludedChannels', JSON.stringify(merged))
      await db.settings.removeAsync({ _id: 'sponsorBlockMarkOnlyChannels' })
    }

    return db.settings.findAsync({ _id: { $ne: 'bounds' } })
  }

  static upsert(_id, value) {
    return db.settings.updateAsync({ _id }, { _id, value }, { upsert: true })
  }

  // ******************** //
  // Unique Electron main process handlers
  static _findAppReadyRelatedSettings() {
    return db.settings.findAsync({
      _id: {
        $in: [
          'disableSmoothScrolling',
          'useProxy',
          'proxyProtocol',
          'proxyHostname',
          'proxyPort',
          'backendFallback',
          'backendPreference',
          'hideToTrayOnMinimize',
          'handleFreeTubeLinks',
          'framelessWindow',
        ]
      }
    })
  }

  static _findOne(_id) {
    return db.settings.findOneAsync({ _id })
  }

  static _findSidenavSettings() {
    return {
      hideExplore: db.settings.findOneAsync({ _id: 'hideExplore' }),
      hidePopularVideos: db.settings.findOneAsync({ _id: 'hidePopularVideos' }),
      hidePlaylists: db.settings.findOneAsync({ _id: 'hidePlaylists' }),
    }
  }

  static _updateBounds(value) {
    return db.settings.updateAsync({ _id: 'bounds' }, { _id: 'bounds', value }, { upsert: true })
  }
  // ******************** //
}

/**
 * Fjernsyn: a history record without the video's description. The description
 * is four fifths of a record's bytes, nothing ever reads it back out of
 * history (every reader wants `watchProgress`, `viewCount`, or only whether
 * the record is there), and it is not one of the keys a restore needs
 * (`HISTORY_REQUIRED_KEYS`). Keeping it made the backup folder tens of
 * megabytes, every byte of which travels on each write.
 * @param {object} record
 */
function withoutDescription(record) {
  if (record?.description === undefined) { return record }

  const { description, ...kept } = record
  return kept
}

class History {
  static async find() {
    // Shed from what earlier versions stored, and from anything a machine
    // still on one publishes into the folder. Counted first so that the usual
    // case, with nothing to shed, writes nothing.
    if (await db.history.countAsync({ description: { $exists: true } }) > 0) {
      await db.history.updateAsync({ description: { $exists: true } }, { $unset: { description: '' } }, { multi: true })
    }

    return db.history.findAsync({}).sort({ timeWatched: -1 })
  }

  static upsert(record) {
    return db.history.updateAsync({ videoId: record.videoId }, withoutDescription(record), { upsert: true })
  }

  static async overwrite(records) {
    await db.history.removeAsync({}, { multi: true })

    await db.history.insertAsync(records.map(withoutDescription))
  }

  static updateWatchProgress(videoId, watchProgress) {
    return db.history.updateAsync({ videoId }, { $set: { watchProgress } }, { upsert: true })
  }

  static updateLastViewedPlaylist(videoId, lastViewedPlaylistId, lastViewedPlaylistType, lastViewedPlaylistItemId) {
    return db.history.updateAsync({ videoId }, { $set: { lastViewedPlaylistId, lastViewedPlaylistType, lastViewedPlaylistItemId } }, { upsert: true })
  }

  static unsetLastViewedPlaylistForVideos(videoIds, lastViewedPlaylistId) {
    return db.history.updateAsync(
      {
        videoId: { $in: videoIds },
        lastViewedPlaylistId: lastViewedPlaylistId
      },
      { $unset: { lastViewedPlaylistId: '', lastViewedPlaylistType: '', lastViewedPlaylistItemId: '' } },
      { multi: true }
    )
  }

  static unsetLastViewedPlaylists(lastViewedPlaylistIds) {
    return db.history.updateAsync(
      {
        lastViewedPlaylistId: { $in: lastViewedPlaylistIds }
      },
      { $unset: { lastViewedPlaylistId: '', lastViewedPlaylistType: '', lastViewedPlaylistItemId: '' } },
      { multi: true }
    )
  }

  static delete(videoId) {
    return db.history.removeAsync({ videoId })
  }

  static deleteAll() {
    return db.history.removeAsync({}, { multi: true })
  }
}

class Profiles {
  static create(profile) {
    return db.profiles.insertAsync(profile)
  }

  static find() {
    return db.profiles.findAsync({})
  }

  static upsert(profile) {
    return db.profiles.updateAsync({ _id: profile._id }, profile, { upsert: true })
  }

  static addChannelToProfiles(channel, profileIds) {
    if (profileIds.length === 1) {
      return db.profiles.updateAsync(
        { _id: profileIds[0] },
        { $push: { subscriptions: channel } }
      )
    } else {
      return db.profiles.updateAsync(
        { _id: { $in: profileIds } },
        { $push: { subscriptions: channel } },
        { multi: true }
      )
    }
  }

  /**
   * Many channels out of many profiles in one write. Taking them out one at a
   * time rewrites each profile once per channel, and the database file grows
   * by a whole profile every time.
   * @param {string[]} channelIds
   * @param {string[]} profileIds
   */
  static removeChannelsFromProfiles(channelIds, profileIds) {
    return db.profiles.updateAsync(
      { _id: { $in: profileIds } },
      { $pull: { subscriptions: { id: { $in: channelIds } } } },
      { multi: true }
    )
  }

  static removeChannelFromProfiles(channelId, profileIds) {
    if (profileIds.length === 1) {
      return db.profiles.updateAsync(
        { _id: profileIds[0] },
        { $pull: { subscriptions: { id: channelId } } }
      )
    } else {
      return db.profiles.updateAsync(
        { _id: { $in: profileIds } },
        { $pull: { subscriptions: { id: channelId } } },
        { multi: true }
      )
    }
  }

  static delete(id) {
    return db.profiles.removeAsync({ _id: id })
  }
}

class Playlists {
  static create(playlists) {
    return db.playlists.insertAsync(playlists)
  }

  static find() {
    return db.playlists.findAsync({})
  }

  static upsert(playlist) {
    return db.playlists.updateAsync({ _id: playlist._id }, { $set: playlist }, { upsert: true })
  }

  static upsertVideoByPlaylistId(_id, lastUpdatedAt, videoData) {
    return db.playlists.updateAsync(
      { _id },
      {
        $push: { videos: videoData },
        $set: { lastUpdatedAt }
      },
      { upsert: true }
    )
  }

  static upsertVideosByPlaylistId(_id, lastUpdatedAt, videos) {
    return db.playlists.updateAsync(
      { _id },
      {
        $push: { videos: { $each: videos } },
        $set: { lastUpdatedAt }
      },
      { upsert: true }
    )
  }

  static delete(_id) {
    return db.playlists.removeAsync({ _id, protected: { $ne: true } })
  }

  static deleteVideoIdByPlaylistId(_id, lastUpdatedAt, videoId, playlistItemId) {
    if (playlistItemId != null) {
      return db.playlists.updateAsync(
        { _id },
        {
          $pull: { videos: { playlistItemId } },
          $set: { lastUpdatedAt }
        },
        { upsert: true }
      )
    } else if (videoId != null) {
      return db.playlists.updateAsync(
        { _id },
        {
          $pull: { videos: { videoId } },
          $set: { lastUpdatedAt }
        },
        { upsert: true }
      )
    } else {
      throw new Error(`Both videoId & playlistItemId are absent, _id: ${_id}`)
    }
  }

  static deleteVideoIdsByPlaylistId(_id, lastUpdatedAt, playlistItemIds) {
    return db.playlists.updateAsync(
      { _id },
      {
        $pull: { videos: { playlistItemId: { $in: playlistItemIds } } },
        $set: { lastUpdatedAt }
      },
      { upsert: true }
    )
  }

  static deleteAllVideosByPlaylistId(_id) {
    return db.playlists.updateAsync(
      { _id },
      { $set: { videos: [] } },
      { upsert: true }
    )
  }

  static deleteMultiple(ids) {
    return db.playlists.removeAsync({ _id: { $in: ids }, protected: { $ne: true } })
  }

  static deleteAll() {
    return db.playlists.removeAsync({}, { multi: true })
  }
}

class SearchHistory {
  static find() {
    return db.searchHistory.findAsync({}).sort({ lastUpdatedAt: -1 })
  }

  static upsert(searchHistoryEntry) {
    return db.searchHistory.updateAsync({ _id: searchHistoryEntry._id }, searchHistoryEntry, { upsert: true })
  }

  static async overwrite(records) {
    await db.searchHistory.removeAsync({}, { multi: true })

    await db.searchHistory.insertAsync(records)
  }

  static delete(_id) {
    return db.searchHistory.removeAsync({ _id: _id })
  }

  static deleteAll() {
    return db.searchHistory.removeAsync({}, { multi: true })
  }
}

class SubscriptionCache {
  static find() {
    return db.subscriptionCache.findAsync({})
  }

  static updateVideosByChannelId(channelId, entries, timestamp) {
    return db.subscriptionCache.updateAsync(
      { _id: channelId },
      { $set: { videos: entries, videosTimestamp: timestamp } },
      { upsert: true }
    )
  }

  static updateLiveStreamsByChannelId(channelId, entries, timestamp) {
    return db.subscriptionCache.updateAsync(
      { _id: channelId },
      { $set: { liveStreams: entries, liveStreamsTimestamp: timestamp } },
      { upsert: true }
    )
  }

  static updateShortsByChannelId(channelId, entries, timestamp) {
    return db.subscriptionCache.updateAsync(
      { _id: channelId },
      { $set: { shorts: entries, shortsTimestamp: timestamp } },
      { upsert: true }
    )
  }

  static async updateVideosWithChannelPageVideosByChannelId(channelId, entries) {
    const doc = await db.subscriptionCache.findOneAsync({ _id: channelId }, { videos: 1 })

    if (!Array.isArray(doc?.videos)) {
      return
    }

    // Note that the timestamp is deliberately not bumped: this fills in detail
    // that was missing, it does not make the feed any fresher than it was.
    if (mergeChannelPageVideoDetails(doc.videos, entries)) {
      await db.subscriptionCache.updateAsync(
        { _id: channelId },
        { $set: { videos: doc.videos } }
      )
    }
  }

  static async updateLiveStreamsWithChannelPageVideosByChannelId(channelId, entries) {
    const doc = await db.subscriptionCache.findOneAsync({ _id: channelId }, { liveStreams: 1 })

    if (!Array.isArray(doc?.liveStreams)) {
      return
    }

    // As with videos, the timestamp is left alone: this fills in detail that was
    // missing rather than making the feed any fresher
    if (mergeChannelPageVideoDetails(doc.liveStreams, entries)) {
      await db.subscriptionCache.updateAsync(
        { _id: channelId },
        { $set: { liveStreams: doc.liveStreams } }
      )
    }
  }

  static async updateShortsWithChannelPageShortsByChannelId(channelId, entries) {
    const doc = await db.subscriptionCache.findOneAsync({ _id: channelId }, { shorts: 1 })

    if (!Array.isArray(doc?.shorts)) {
      return
    }

    let hasUpdates = false

    doc.shorts.forEach(cachedVideo => {
      const channelVideo = entries.find(short => cachedVideo.videoId === short.videoId)
      if (!channelVideo) { return }

      hasUpdates = true

      // authorId probably never changes, so we don't need to update that
      cachedVideo.title = channelVideo.title
      cachedVideo.author = channelVideo.author

      // as the channel shorts page only has compact view counts for numbers above 1000 e.g. 12k
      // and the RSS feeds include an exact value, we only want to overwrite it when the number is larger than the cached value
      // 12345 vs 12000 => 12345
      // 12345 vs 15000 => 15000
      if (channelVideo.viewCount > cachedVideo.viewCount) {
        cachedVideo.viewCount = channelVideo.viewCount
      }
    })

    if (hasUpdates) {
      await db.subscriptionCache.updateAsync(
        { _id: channelId },
        { $set: { shorts: doc.shorts } }
      )
    }
  }

  static updateCommunityPostsByChannelId(channelId, entries, timestamp) {
    return db.subscriptionCache.updateAsync(
      { _id: channelId },
      { $set: { communityPosts: entries, communityPostsTimestamp: timestamp } },
      { upsert: true }
    )
  }

  static deleteMultipleChannels(channelIds) {
    return db.subscriptionCache.removeAsync({ _id: { $in: channelIds } }, { multi: true })
  }

  static deleteAll() {
    return db.subscriptionCache.removeAsync({}, { multi: true })
  }
}

/**
 * One record per channel, by channel id, holding what the app has learned
 * about it along the way. Each kind of knowledge is a field of its own, set
 * alone, so that one never overwrites another.
 */
class Channels {
  static find() {
    return db.channels.findAsync({})
  }

  static updateTags(channelId, channelTags) {
    return db.channels.updateAsync(
      { _id: channelId },
      { $set: { channelTags } },
      { upsert: true }
    )
  }

  static updateVideoSamples(channelId, videoSamples) {
    return db.channels.updateAsync(
      { _id: channelId },
      { $set: { videoSamples } },
      { upsert: true }
    )
  }
}

/**
 * One record per video, by video id: whether YouTube labels it "Made with AI"
 * (`ai`), and when that was found out (`checkedAt`). Written once per video,
 * as a creator declares the label at upload; a later write for the same video
 * replaces the record whole.
 */
class AiVerdicts {
  static find() {
    return db.aiVerdicts.findAsync({})
  }

  static upsert(videoId, ai, checkedAt) {
    return db.aiVerdicts.updateAsync(
      { _id: videoId },
      { _id: videoId, ai, checkedAt },
      { upsert: true }
    )
  }
}

/**
 * The Later list: one record per video, by the video's ref (its videoId for
 * YouTube). Every write touches one record and only the fields it names, so
 * the scheduler changing an alarm and another window moving an item never
 * overwrite each other.
 *
 * Every write of the list runs in one queue, in the order asked, and the
 * keeper's take in of another machine's intents joins it
 * (`main/backup/keeper.js`). A take in reads the list, folds the events onto
 * its own copy and writes the records one at a time, so without the queue a
 * local write made between the read and those writes is written over by the
 * copy the fold started from.
 */
let laterQueue = Promise.resolve()

/**
 * @template T
 * @param {() => Promise<T>} write
 * @returns {Promise<T>}
 */
function inLaterQueue(write) {
  const run = laterQueue.then(write)
  laterQueue = run.catch(() => {})
  return run
}

class Later {
  static find() {
    return db.later.findAsync({})
  }

  static upsert(item) {
    return inLaterQueue(() => db.later.updateAsync({ _id: item._id }, item, { upsert: true }))
  }

  static updatePosition(_id, position) {
    return inLaterQueue(() => db.later.updateAsync({ _id }, { $set: { position } }))
  }

  /**
   * Every position of a renumber in one call: written one at a time, the list
   * passes through orders it was never in, which a watcher of this class
   * cannot tell from a move.
   * @param {{ _id: string, position: number }[]} positions
   */
  static async updatePositions(positions) {
    for (const { _id, position } of positions) {
      await db.later.updateAsync({ _id }, { $set: { position } })
    }
  }

  /**
   * @param {string} _id
   * @param {{ at: number, armedAt: number } | null} alarm
   * @param {number} [premiereDate] the stated time, when it moved with the alarm
   */
  static updateAlarm(_id, alarm, premiereDate) {
    const fields = typeof premiereDate === 'number' ? { alarm, premiereDate } : { alarm }
    return inLaterQueue(() => db.later.updateAsync({ _id }, { $set: fields }))
  }

  static updateViewCount(_id, viewCount) {
    return inLaterQueue(() => db.later.updateAsync({ _id }, { $set: { viewCount } }))
  }

  static delete(_id) {
    return inLaterQueue(() => db.later.removeAsync({ _id }))
  }

  static deleteAll() {
    return inLaterQueue(() => db.later.removeAsync({}, { multi: true }))
  }
}

/**
 * Communities: the followed sources, by source id, their shares, by source
 * id and video ref (`helpers/communities/shares.js`), and each community
 * video's own details, by video ref (`helpers/communities/details.js`).
 *
 * Shares are only ever added or updated here, never dropped while their source
 * is followed: a share that falls out of a feed stays. Unfollowing a source
 * removes its shares with it. Putting shares writes the new ones in one insert,
 * which is one append to the file however many there are, and updates the
 * fields of those already there.
 *
 * Every write of a source, its shares or its own data runs in one queue, one
 * after another, in the order asked, so that two windows putting the same
 * shares at once cannot both insert them, and so that what a refresh writes
 * after an unfollow cannot bring the source back: inside the queue, shares
 * and data of a source with no record are dropped, and a refresh updates its
 * source's record (`updateSource`), which never creates one. Only following
 * creates a record (`upsertSource`).
 */
let communitiesQueue = Promise.resolve()

/**
 * @template T
 * @param {() => Promise<T>} write
 * @returns {Promise<T>}
 */
function inCommunitiesQueue(write) {
  const run = communitiesQueue.then(write)
  communitiesQueue = run.catch(() => {})
  return run
}

/**
 * @param {string[]} sourceIds
 * @returns {Promise<Set<string>>} those of them that are followed
 */
async function followedOf(sourceIds) {
  const found = await db.communitySources.findAsync({ _id: { $in: [...new Set(sourceIds)] } }, { _id: 1 })
  return new Set(found.map(source => source._id))
}

class Communities {
  static findSources() {
    return db.communitySources.findAsync({})
  }

  static findShares() {
    return db.communityShares.findAsync({})
  }

  /**
   * Follows a source: creates its record, or replaces it
   *
   * @param {{ _id: string }} source
   */
  static upsertSource(source) {
    return inCommunitiesQueue(() => db.communitySources.updateAsync({ _id: source._id }, source, { upsert: true }))
  }

  /**
   * Replaces a followed source's record, and does nothing for one that is
   * not followed: what a refresh writes of a source unfollowed meanwhile
   *
   * @param {{ _id: string }} source
   * @returns {Promise<{ updated: number }>}
   */
  static updateSource(source) {
    return inCommunitiesQueue(async () => {
      const { numAffected } = await db.communitySources.updateAsync({ _id: source._id }, source, { upsert: false })
      return { updated: numAffected }
    })
  }

  /**
   * @param {{ _id: string, sourceId?: string }[]} shares
   * @returns {Promise<{ added: number, updated: number, dropped: string[] }>}
   *   `dropped`, the ids of those of a source not followed, which were not written
   */
  static putShares(shares) {
    return inCommunitiesQueue(() => putCommunityShares(shares))
  }

  /**
   * Unfollows a source: removes its shares, its own data and its record, in
   * that order, so that a removal cut short leaves the source followed, and
   * a refresh brings its shares back, rather than shares of nothing. In turn
   * with the other writes, so that a put under way cannot leave a share
   * behind it, and none asked for after it can bring one back.
   * The videos' details stay: they belong to the video, which another source
   * may share.
   *
   * @param {string} sourceId
   * @returns {Promise<{ shares: number }>} how many shares were removed
   */
  static removeSource(sourceId) {
    return inCommunitiesQueue(async () => {
      const shares = await db.communityShares.removeAsync({ sourceId }, { multi: true })
      await db.communitySourceData.removeAsync({ _id: sourceId }, {})
      await db.communitySources.removeAsync({ _id: sourceId }, {})
      return { shares }
    })
  }

  static findVideos() {
    return db.communityVideos.findAsync({})
  }

  /**
   * Keeps each video's details, replacing what was kept for it
   * (`helpers/communities/details.js`)
   *
   * @param {{ _id: string }[]} videos
   */
  static async putVideos(videos) {
    for (const video of videos) {
      await db.communityVideos.updateAsync({ _id: video._id }, video, { upsert: true })
    }
  }

  static findSourceData() {
    return db.communitySourceData.findAsync({})
  }

  /**
   * Keeps a source's own data, by the source's id, replacing what was kept;
   * nothing for a source not followed
   *
   * @param {{ _id: string }} record
   * @returns {Promise<{ kept: boolean }>}
   */
  static putSourceData(record) {
    return inCommunitiesQueue(async () => {
      if (!(await followedOf([record._id])).has(record._id)) {
        return { kept: false }
      }

      await db.communitySourceData.updateAsync({ _id: record._id }, record, { upsert: true })
      return { kept: true }
    })
  }
}

/**
 * @param {{ _id: string, sourceId?: string }[]} shares
 * @returns {Promise<{ added: number, updated: number, dropped: string[] }>}
 */
async function putCommunityShares(shares) {
  // The last of a share given twice wins, as it would one write after another
  const byId = new Map(shares.map(share => [share._id, share]))
  const ids = [...byId.keys()]

  /** @type {Map<string, string>} the source of each share already kept */
  const known = new Map((await db.communityShares.findAsync({ _id: { $in: ids } }, { _id: 1, sourceId: 1 })).map(share => [share._id, share.sourceId]))

  // An update may give only the fields that changed: the share kept names its source
  const sourceOf = id => byId.get(id).sourceId ?? known.get(id)
  const followed = await followedOf(ids.map(sourceOf).filter(sourceId => typeof sourceId === 'string'))
  const dropped = ids.filter(id => !followed.has(sourceOf(id)))
  const writable = ids.filter(id => followed.has(sourceOf(id)))

  const fresh = writable.filter(id => !known.has(id)).map(id => byId.get(id))
  if (fresh.length > 0) {
    await db.communityShares.insertAsync(fresh)
  }

  // One update, and one appended line, per share already kept, so the
  // renderer puts only the shares that are new or changed
  // (`helpers/communities/shares.js`, `sharesToPut`)
  const kept = writable.filter(id => known.has(id))
  for (const id of kept) {
    const { _id, ...fields } = byId.get(id)
    await db.communityShares.updateAsync({ _id }, { $set: fields })
  }

  return { added: fresh.length, updated: kept.length, dropped }
}

function loadDatastores() {
  return Promise.allSettled([
    db.settings.loadDatabaseAsync(),
    db.history.loadDatabaseAsync(),
    db.profiles.loadDatabaseAsync(),
    db.playlists.loadDatabaseAsync(),
    db.searchHistory.loadDatabaseAsync(),
    db.subscriptionCache.loadDatabaseAsync(),
    db.channels.loadDatabaseAsync(),
    db.aiVerdicts.loadDatabaseAsync(),
    db.later.loadDatabaseAsync(),
    db.communitySources.loadDatabaseAsync(),
    db.communityShares.loadDatabaseAsync(),
    db.communityVideos.loadDatabaseAsync(),
    db.communitySourceData.loadDatabaseAsync(),
  ])
}

function compactAllDatastores() {
  return Promise.allSettled([
    db.settings.compactDatafileAsync(),
    db.history.compactDatafileAsync(),
    db.profiles.compactDatafileAsync(),
    db.playlists.compactDatafileAsync(),
    db.searchHistory.compactDatafileAsync(),
    db.subscriptionCache.compactDatafileAsync(),
    db.channels.compactDatafileAsync(),
    db.aiVerdicts.compactDatafileAsync(),
    db.later.compactDatafileAsync(),
    db.communitySources.compactDatafileAsync(),
    db.communityShares.compactDatafileAsync(),
    db.communityVideos.compactDatafileAsync(),
    db.communitySourceData.compactDatafileAsync(),
  ])
}

export {
  Settings as settings,
  History as history,
  Profiles as profiles,
  Playlists as playlists,
  SearchHistory as searchHistory,
  SubscriptionCache as subscriptionCache,
  Channels as channels,
  AiVerdicts as aiVerdicts,
  Later as later,
  Communities as communities,

  inCommunitiesQueue,
  inLaterQueue,
  loadDatastores,
  compactAllDatastores,
}
