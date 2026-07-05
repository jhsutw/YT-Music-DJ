// background.js — Queue Manager & API proxy (avoids CORS in popup/content)

import { resolveTagsFromText } from '../utils/openai.js';
import { searchMusicVideos } from '../utils/youtube.js';
import { addToHistory } from '../utils/history.js';

// State is persisted to chrome.storage.local so it survives BOTH the popup
// closing and the Manifest V3 service worker being terminated when idle.
const STATE_KEY = 'dj_state';

let state = null;
let hydratePromise = null;

function defaultState() {
  return {
    queue: [],
    currentIndex: 0,
    feedbackHistory: [],
    // tracks how many feedback entries arrived since the last (re)search
    feedbackSinceSearch: 0
  };
}

// Load state from storage once per service-worker lifetime.
async function ensureState() {
  if (state) return state;
  if (!hydratePromise) {
    hydratePromise = chrome.storage.local.get(STATE_KEY).then((data) => {
      state = data[STATE_KEY] || defaultState();
      return state;
    });
  }
  await hydratePromise;
  return state;
}

async function persistState() {
  if (state) await chrome.storage.local.set({ [STATE_KEY]: state });
}

// ---------- helpers ----------

async function getKeys() {
  const data = await chrome.storage.local.get(['openai_api_key', 'youtube_api_key']);
  return {
    openaiKey: data.openai_api_key || '',
    youtubeKey: data.youtube_api_key || ''
  };
}

async function getLastInputs() {
  const data = await chrome.storage.local.get(['last_selected_tags', 'last_user_text']);
  return {
    selectedTags: data.last_selected_tags || {},
    userText: data.last_user_text || ''
  };
}

async function getYouTubeTabId() {
  const tabs = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
  if (tabs.length) {
    // prefer the active one
    const active = tabs.find((t) => t.active) || tabs[0];
    return active.id;
  }
  return null;
}

function broadcastToPopup(message) {
  // Best-effort; popup may be closed.
  chrome.runtime.sendMessage(message).catch(() => {});
}

async function navigateContentTo(videoId) {
  const tabId = await getYouTubeTabId();
  if (tabId == null) return false;
  const url = 'https://www.youtube.com/watch?v=' + videoId;
  // Navigate the tab directly from the background. This does NOT depend on a
  // content script already being present in the tab (it may be missing if the
  // YouTube tab was opened before the extension was loaded).
  try {
    await chrome.tabs.update(tabId, { url });
    return true;
  } catch (e) {
    return false;
  }
}

// ---------- re-search (silent queue tail update) ----------

async function runReSearch() {
  try {
    await ensureState();
    const { openaiKey, youtubeKey } = await getKeys();
    if (!openaiKey || !youtubeKey) return;
    const { selectedTags, userText } = await getLastInputs();

    const resolved = await resolveTagsFromText(
      selectedTags,
      userText,
      openaiKey,
      state.feedbackHistory
    );
    const results = await searchMusicVideos(resolved, youtubeKey);

    // Append new, non-duplicate videos to the queue tail.
    const existing = new Set(state.queue.map((v) => v.videoId));
    const fresh = results.filter((v) => !existing.has(v.videoId));
    if (fresh.length) {
      state.queue = state.queue.concat(fresh);
      broadcastToPopup({ type: 'QUEUE_UPDATED', payload: { queue: state.queue } });
    }
    state.feedbackSinceSearch = 0;
    await persistState();
  } catch (e) {
    // Silent — do not interrupt playback on re-search failure.
    console.warn('[YT Music DJ] re-search failed:', e.message);
  }
}

// ---------- message handling ----------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { type, payload } = message || {};

  switch (type) {
    case 'RESOLVE_TAGS': {
      (async () => {
        try {
          await ensureState();
          const { openaiKey } = await getKeys();
          const resolved = await resolveTagsFromText(
            payload.selectedTags,
            payload.userText,
            openaiKey,
            state.feedbackHistory
          );
          sendResponse({ ok: true, resolved });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
      })();
      return true;
    }

    case 'SEARCH': {
      (async () => {
        try {
          const { youtubeKey } = await getKeys();
          const results = await searchMusicVideos(payload.resolvedTags, youtubeKey);
          sendResponse({ ok: true, results });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
      })();
      return true;
    }

    case 'START_QUEUE': {
      (async () => {
        await ensureState();
        state.queue = payload.videos || [];
        state.currentIndex = 0;
        state.feedbackSinceSearch = 0;
        const first = state.queue[0];
        await persistState();
        if (first) {
          navigateContentTo(first.videoId);
          sendResponse({ ok: true, videoId: first.videoId });
        } else {
          sendResponse({ ok: false, error: 'EMPTY_QUEUE' });
        }
      })();
      return true;
    }

    case 'NEXT_VIDEO': {
      (async () => {
        await ensureState();
        state.currentIndex += 1;
        const next = state.queue[state.currentIndex];
        await persistState();
        if (next) {
          navigateContentTo(next.videoId);
          broadcastToPopup({
            type: 'NOW_PLAYING',
            payload: { video: next, index: state.currentIndex }
          });
          sendResponse({ ok: true, videoId: next.videoId });
        } else {
          broadcastToPopup({ type: 'QUEUE_ENDED' });
          sendResponse({ ok: true, ended: true });
        }
      })();
      return true;
    }

    case 'PLAY_INDEX': {
      (async () => {
        await ensureState();
        const idx = payload.index;
        const video = state.queue[idx];
        if (!video) {
          sendResponse({ ok: false, error: 'INVALID_INDEX' });
          return;
        }
        state.currentIndex = idx;
        await persistState();
        navigateContentTo(video.videoId);
        broadcastToPopup({
          type: 'NOW_PLAYING',
          payload: { video, index: idx }
        });
        sendResponse({ ok: true, videoId: video.videoId });
      })();
      return true;
    }

    case 'GET_QUEUE': {
      (async () => {
        await ensureState();
        sendResponse({
          ok: true,
          queue: state.queue,
          currentIndex: state.currentIndex,
          current: state.queue[state.currentIndex] || null
        });
      })();
      return true;
    }

    case 'FEEDBACK': {
      (async () => {
        await ensureState();
        const entry = {
          videoId: payload.videoId,
          title: payload.title,
          action: payload.action
        };
        state.feedbackHistory.push(entry);
        if (state.feedbackHistory.length > 20) {
          state.feedbackHistory = state.feedbackHistory.slice(-20);
        }
        state.feedbackSinceSearch += 1;

        // On skip, advance immediately.
        if (payload.action === 'skip') {
          state.currentIndex += 1;
          const next = state.queue[state.currentIndex];
          if (next) {
            navigateContentTo(next.videoId);
            broadcastToPopup({
              type: 'NOW_PLAYING',
              payload: { video: next, index: state.currentIndex }
            });
          } else {
            broadcastToPopup({ type: 'QUEUE_ENDED' });
          }
        }

        await persistState();
        sendResponse({ ok: true });

        // After 3+ new signals, silently re-search and update the tail.
        if (state.feedbackSinceSearch >= 3) {
          runReSearch();
        }
      })();
      return true;
    }

    case 'VIDEO_STARTED': {
      addToHistory(payload.videoId);
      sendResponse({ ok: true });
      return true;
    }

    case 'RE_SEARCH': {
      runReSearch().then(() => sendResponse({ ok: true }));
      return true;
    }

    default:
      return false;
  }
});
