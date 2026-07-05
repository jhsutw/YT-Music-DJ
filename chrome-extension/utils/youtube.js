// youtube.js — Search, Filter & Score

import { buildCacheKey, getCachedResults, setCachedResults } from './cache.js';
import { getRecentHistory } from './history.js';

const MIN_DURATION = 60;  // seconds — include shorter songs (~1 min)
const MAX_DURATION = 720; // seconds — include longer versions / live cuts (12 min)

/**
 * Parse ISO 8601 duration (e.g. PT3M45S) to seconds.
 */
function parseDuration(iso) {
  if (!iso) return 0;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  const h = parseInt(m[1] || '0', 10);
  const min = parseInt(m[2] || '0', 10);
  const s = parseInt(m[3] || '0', 10);
  return h * 3600 + min * 60 + s;
}

/**
 * Extract a BPM number from a description if present.
 */
function extractBpm(text) {
  if (!text) return null;
  const m = text.match(/(\d{2,3})\s*bpm/i);
  return m ? parseInt(m[1], 10) : null;
}

// Keep only the fields we actually use for filtering/scoring/display.
// Full video objects (esp. long descriptions) bloat chrome.storage and can
// blow past its byte quota. The nested shape is preserved so the downstream
// filter/score code keeps working unchanged.
function slimVideo(v) {
  const s = v.snippet || {};
  const thumbs = s.thumbnails || {};
  return {
    id: v.id,
    snippet: {
      title: s.title || '',
      channelTitle: s.channelTitle || '',
      description: (s.description || '').slice(0, 800),
      tags: Array.isArray(s.tags) ? s.tags.slice(0, 30) : undefined,
      thumbnails: {
        medium: thumbs.medium || thumbs.high || thumbs.default || undefined
      }
    },
    contentDetails: { duration: v.contentDetails?.duration || '' },
    statistics: { viewCount: v.statistics?.viewCount || '0' }
  };
}

async function fetchVideoIds(query, apiKey, withCategory) {
  const params = {
    part: 'snippet',
    type: 'video',
    maxResults: '50',
    q: query,
    key: apiKey
  };
  if (withCategory) params.videoCategoryId = '10';
  const searchParams = new URLSearchParams(params);
  const resp = await fetch(
    `https://www.googleapis.com/youtube/v3/search?${searchParams.toString()}`
  );
  if (resp.status === 403) throw new Error('YOUTUBE_QUOTA_EXCEEDED');
  if (!resp.ok) throw new Error('YOUTUBE_SEARCH_ERROR');
  const data = await resp.json();
  return (data.items || []).map((item) => item.id?.videoId).filter(Boolean);
}

function tempoMatchesBpm(tempo, bpm) {
  if (bpm == null) return false;
  if (tempo === 'slow') return bpm < 90;
  if (tempo === 'medium') return bpm >= 90 && bpm <= 130;
  if (tempo === 'fast') return bpm > 130;
  return false;
}

/**
 * Main entry: search → details → filter → score → top 10.
 * @returns {Promise<Array>} top 10 scored result objects
 */
export async function searchMusicVideos(resolvedTags, apiKey) {
  if (!apiKey) {
    throw new Error('YOUTUBE_KEY_MISSING');
  }

  const searchKeywords = resolvedTags.searchKeywords || [];
  const filterHints = (resolvedTags.filterHints || []).map((h) => h.toLowerCase());
  const tempo = resolvedTags.tempo || null;

  // Per-dimension hint groups for tiered scoring.
  const filterHintsByDim = resolvedTags.filterHintsByDimension || {};
  const dimKeys = Object.keys(filterHintsByDim).filter(
    (k) => (filterHintsByDim[k] || []).length > 0
  );

  // Language guard: when the user explicitly picked a song language, penalise
  // titles whose script obviously mismatches (e.g. Chinese-titled videos when
  // English songs were requested).
  const langVals = []
    .concat(resolvedTags.language || [])
    .map((v) => String(v).toLowerCase());
  const wantsEnglish = langVals.some((v) => v.includes('英文') || v.includes('english'));
  const wantsChinese = langVals.some(
    (v) => v.includes('中文') || v.includes('chinese') || v.includes('mandarin')
  );

  const cacheKey = buildCacheKey(searchKeywords);

  // Step 1 — cache
  let rawResults = await getCachedResults(cacheKey);

  if (!rawResults) {
    // Step 2 — tiered search. Tier 1 restricts to the Music category (clean
    // results); later tiers drop the category and shorten the query so an
    // over-specific keyword set never leads to an empty queue.
    const primary = searchKeywords.join(' ').trim() || 'music';
    const tiers = [
      { q: primary, cat: true },
      { q: primary, cat: false }
    ];
    if (searchKeywords.length > 2) {
      tiers.push({ q: searchKeywords.slice(0, 2).join(' '), cat: false });
    }
    if (searchKeywords.length > 0) {
      tiers.push({ q: searchKeywords[0] + ' music', cat: false });
    }

    const idSet = new Set();
    const videoIds = [];
    for (const tier of tiers) {
      const ids = await fetchVideoIds(tier.q, apiKey, tier.cat);
      for (const id of ids) {
        if (!idSet.has(id)) {
          idSet.add(id);
          videoIds.push(id);
        }
      }
      if (videoIds.length >= 10) break; // enough candidates, save quota
    }

    if (!videoIds.length) {
      return [];
    }

    // Step 3 — video details
    const detailParams = new URLSearchParams({
      part: 'snippet,contentDetails,statistics',
      id: videoIds.slice(0, 50).join(','), // videos API caps at 50 ids
      key: apiKey
    });
    const detailResp = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?${detailParams.toString()}`
    );
    if (detailResp.status === 403) throw new Error('YOUTUBE_QUOTA_EXCEEDED');
    if (!detailResp.ok) throw new Error('YOUTUBE_DETAILS_ERROR');

    const detailData = await detailResp.json();
    rawResults = (detailData.items || []).map(slimVideo);

    if (rawResults.length > 0) await setCachedResults(cacheKey, rawResults);
  }

  // Step 4 — filter (broadened)
  // Only the duration sanity-check is a HARD filter (keeps real songs, drops
  // shorts / long mixes). We intentionally KEEP videos without tags and keep
  // loosely-related videos so the queue can always be filled to 10.
  const recentHistory = await getRecentHistory(50);
  const historySet = new Set(recentHistory);

  // Tiered duration filter: prefer song-length videos, but relax the band
  // (and finally drop the filter entirely) rather than return an empty queue.
  const inBand = [];
  const nearBand = [];
  for (const video of rawResults) {
    const duration = parseDuration(video.contentDetails?.duration);
    if (duration >= MIN_DURATION && duration <= MAX_DURATION) inBand.push(video);
    else if (duration >= 30 && duration <= 1800) nearBand.push(video);
  }
  let filtered = inBand;
  if (filtered.length < 10) filtered = inBand.concat(nearBand);
  if (!filtered.length) filtered = rawResults;

  // Step 5 — score
  const scored = filtered.map((video) => {
    const snippet = video.snippet || {};
    const tags = (snippet.tags || []).map((t) => t.toLowerCase());
    const description = (snippet.description || '').toLowerCase();
    const title = (snippet.title || '').toLowerCase();
    const channelTitle = (snippet.channelTitle || '').toLowerCase();
    const viewCount = parseInt(video.statistics?.viewCount || '0', 10);

    const hintHits = (h) =>
      tags.some((t) => t.includes(h)) ||
      description.includes(h) ||
      title.includes(h) ||
      channelTitle.includes(h);

    // Primary score: how many dimensions are satisfied.
    // A dimension is satisfied if ANY of its hints appears in title, tags,
    // description, or channel name. This creates natural tiers.
    // "先放寬同一題（OR 同維度）再放寬跨題（drop 整個維度）"
    const dimensionsMatched = dimKeys.filter((dim) => {
      const hints = (filterHintsByDim[dim] || []).map((h) => h.toLowerCase());
      return hints.some(hintHits);
    }).length;

    // Artist is the strongest signal: a title/channel hit on the artist name
    // must outrank ANY combination of other dimension matches. Only title and
    // channel count — descriptions of unrelated videos often name-drop artists.
    const artistHints = (filterHintsByDim.artist || []).map((h) => h.toLowerCase());
    const artistBonus = artistHints.some(
      (h) => title.includes(h) || channelTitle.includes(h)
    )
      ? 1000
      : 0;

    // Secondary quality score: hint density across all fields (tiebreaker within same tier).
    const n = filterHints.length || 1;
    const tagMatches = filterHints.filter((h) => tags.some((t) => t.includes(h))).length;
    const descMatches = filterHints.filter((h) => description.includes(h)).length;
    const titleMatches = filterHints.filter((h) => title.includes(h)).length;
    const qualityScore =
      (tagMatches / n) * 4 + (descMatches / n) * 3 + (titleMatches / n) * 2;

    const bpm = extractBpm(snippet.description);
    const tempoBonus = tempo && tempoMatchesBpm(tempo, bpm) ? 1 : 0;
    const popularityBonus = viewCount > 1000000 ? 1 : 0;

    // Script-mismatch penalty: 150 pushes the video more than one dimension
    // tier down, without overriding an explicit artist match (1000).
    const cjkCount = ((snippet.title || '').match(/[一-鿿]/g) || []).length;
    let langPenalty = 0;
    if (wantsEnglish && cjkCount >= 2) langPenalty = 150;
    if (wantsChinese && cjkCount === 0) langPenalty = 150;

    // Artist bonus (×1000) > dimension count (×100) > quality + small bonuses.
    // Falls back to pure quality score when filterHintsByDimension is absent (old cache).
    const score =
      artistBonus +
      (dimKeys.length > 0 ? dimensionsMatched * 100 : 0) +
      qualityScore + tempoBonus + popularityBonus - langPenalty;

    const thumbs = snippet.thumbnails || {};
    const thumbnail =
      thumbs.medium?.url || thumbs.high?.url || thumbs.default?.url || '';

    return {
      videoId: video.id,
      title: snippet.title || '',
      channelTitle: snippet.channelTitle || '',
      thumbnail,
      score
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Always return up to 10: prefer not-recently-played, then backfill with
  // recently-played ones if there aren't enough fresh candidates.
  const fresh = scored.filter((v) => !historySet.has(v.videoId));
  const seen = scored.filter((v) => historySet.has(v.videoId));
  const ordered = fresh.concat(seen);

  // Channel diversity: cap each channel at 2 songs so one content farm can't
  // flood the queue. Artist-matched videos (score >= 1000) are exempt — when
  // the user asked for a specific artist, their official channel SHOULD win.
  const MAX_PER_CHANNEL = 2;
  const perChannel = {};
  const picked = [];
  const overflow = [];
  for (const v of ordered) {
    if (v.score >= 1000) {
      picked.push(v);
    } else {
      const ch = v.channelTitle || '';
      perChannel[ch] = (perChannel[ch] || 0) + 1;
      if (perChannel[ch] <= MAX_PER_CHANNEL) picked.push(v);
      else overflow.push(v);
    }
    if (picked.length >= 10) break;
  }
  // Backfill from overflow only when diversity alone can't fill the queue.
  return picked.concat(overflow).slice(0, 10);
}
