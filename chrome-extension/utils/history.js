// history.js — Playback History

const HISTORY_KEY = 'play_history';
const MAX_HISTORY = 100;

/**
 * Append a videoId to play history, trimming to last 100 entries.
 */
export async function addToHistory(videoId) {
  if (!videoId) return;
  const data = await chrome.storage.local.get(HISTORY_KEY);
  let history = data[HISTORY_KEY] || [];
  // Avoid duplicate consecutive entries but still track repeats over time.
  history.push(videoId);
  if (history.length > MAX_HISTORY) {
    history = history.slice(history.length - MAX_HISTORY);
  }
  await chrome.storage.local.set({ [HISTORY_KEY]: history });
}

/**
 * Return the last n played videoIds (most recent last).
 */
export async function getRecentHistory(n) {
  const data = await chrome.storage.local.get(HISTORY_KEY);
  const history = data[HISTORY_KEY] || [];
  if (!n || n >= history.length) return history;
  return history.slice(history.length - n);
}
