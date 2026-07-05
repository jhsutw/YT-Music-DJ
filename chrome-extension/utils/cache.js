// cache.js — Search Result Cache

const CACHE_TTL = 3600000; // 1 hour
const CACHE_MAX_AGE = 86400000; // 24 hours
const MAX_CACHE_ENTRIES = 20; // hard cap on number of cached searches

/**
 * Generate a simple deterministic hash (MD5-like) from a string.
 * Not cryptographically secure — just a stable cache key.
 */
export function hashKey(str) {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return hash.toString(16);
}

const CACHE_VERSION = 'v2'; // bump to invalidate all existing cache entries

/**
 * Build a cache key from resolved search keywords.
 */
export function buildCacheKey(searchKeywords) {
  const sorted = [...(searchKeywords || [])].sort();
  return CACHE_VERSION + '_' + hashKey(JSON.stringify(sorted));
}

/**
 * Return cached results for a key, or null if missing/expired.
 */
export async function getCachedResults(cacheKey) {
  const storageKey = `cache_${cacheKey}`;
  const data = await chrome.storage.local.get(storageKey);
  const entry = data[storageKey];
  if (!entry || !Array.isArray(entry.results) || entry.results.length === 0) {
    if (entry) await chrome.storage.local.remove(storageKey);
    return null;
  }
  if (Date.now() - entry.timestamp > CACHE_TTL) {
    await chrome.storage.local.remove(storageKey);
    return null;
  }
  return entry.results;
}

/**
 * Write cache entry and clean up entries older than 24h.
 */
export async function setCachedResults(cacheKey, results) {
  const storageKey = `cache_${cacheKey}`;
  await chrome.storage.local.set({
    [storageKey]: { results, timestamp: Date.now() }
  });
  await cleanupOldCache();
}

async function cleanupOldCache() {
  const all = await chrome.storage.local.get(null);
  const now = Date.now();
  const toRemove = [];
  const valid = [];

  for (const key of Object.keys(all)) {
    if (!key.startsWith('cache_')) continue;
    const entry = all[key];
    if (!entry || now - entry.timestamp > CACHE_MAX_AGE) {
      toRemove.push(key);
    } else {
      valid.push({ key, timestamp: entry.timestamp });
    }
  }

  // Enforce MAX_CACHE_ENTRIES: evict oldest first when over the cap.
  if (valid.length > MAX_CACHE_ENTRIES) {
    valid.sort((a, b) => a.timestamp - b.timestamp);
    const excess = valid.slice(0, valid.length - MAX_CACHE_ENTRIES);
    for (const { key } of excess) toRemove.push(key);
  }

  if (toRemove.length) await chrome.storage.local.remove(toRemove);
}
