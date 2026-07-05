// content.js — Auto-play queue controller (runs on youtube.com)

let endedPoller = null;
let lastReportedId = null;
let initInFlight = false;
let watchedVideo = null;
let currentExpectedId = null;
let endedHandled = false;

function cleanup() {
  if (endedPoller) { clearInterval(endedPoller); endedPoller = null; }
  if (watchedVideo) {
    watchedVideo.removeEventListener('ended', onVideoEnded);
    watchedVideo = null;
  }
}

// After an extension reload the context is invalidated: chrome.runtime.id
// becomes undefined. Check this BEFORE calling any chrome API so we never
// reach the point where Chrome throws "Extension context invalidated".
function isContextValid() {
  try { return !!chrome.runtime?.id; } catch (e) { return false; }
}

// Safe wrapper: checks validity, consumes lastError internally, only calls
// the user callback when there was no error.
function sendMessage(msg, callback) {
  if (!isContextValid()) { cleanup(); return; }
  try {
    chrome.runtime.sendMessage(msg, (resp) => {
      try {
        const err = chrome.runtime.lastError; // consume to suppress "Unchecked lastError"
        if (callback && !err) callback(resp);
      } catch (e) {
        cleanup();
      }
    });
  } catch (e) {
    cleanup();
  }
}

function currentVideoIdFromUrl() {
  try {
    return new URL(window.location.href).searchParams.get('v');
  } catch (e) {
    return null;
  }
}

function navigateTo(videoId) {
  if (!videoId) return;
  window.location.href = 'https://www.youtube.com/watch?v=' + videoId + '&autoplay=1';
}

function attemptAutoplay(attempt = 0) {
  const video = document.querySelector('video');
  if (video) {
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        video.muted = true;
        video.play().catch(() => {});
      });
    }
    return;
  }
  if (attempt < 10) setTimeout(() => attemptAutoplay(attempt + 1), 1000);
}

// Turn off YouTube's own autonav so it can't jump to a recommended video
// before our queue advances. Best-effort: the toggle renders lazily.
function disableYouTubeAutonav(attempt = 0) {
  const btn = document.querySelector('.ytp-autonav-toggle-button');
  if (btn) {
    if (btn.getAttribute('aria-checked') === 'true') btn.click();
    return;
  }
  if (attempt < 10) setTimeout(() => disableYouTubeAutonav(attempt + 1), 1000);
}

// Fires the instant the video ends (no polling delay), so our NEXT_VIDEO
// navigation beats YouTube's recommendation autoplay.
function onVideoEnded() {
  if (endedHandled) return;
  if (currentVideoIdFromUrl() !== currentExpectedId) return;
  endedHandled = true;
  cleanup();
  sendMessage({ type: 'NEXT_VIDEO' });
}

// The poller's job is now (re)attaching the 'ended' listener — YouTube swaps
// <video> elements during SPA navigation — plus a missed-event safety net.
function startEndedWatch(expectedId) {
  currentExpectedId = expectedId;
  endedHandled = false;
  if (endedPoller) clearInterval(endedPoller);
  endedPoller = setInterval(() => {
    if (!isContextValid()) { cleanup(); return; }
    const video = document.querySelector('video');
    if (!video) return;
    if (watchedVideo !== video) {
      if (watchedVideo) watchedVideo.removeEventListener('ended', onVideoEnded);
      watchedVideo = video;
      video.addEventListener('ended', onVideoEnded);
    }
    if (video.ended) onVideoEnded(); // safety net if the event was missed
  }, 2000);
}

function init() {
  if (initInFlight) return;
  if (!isContextValid()) return;
  initInFlight = true;

  sendMessage({ type: 'GET_QUEUE' }, (resp) => {
    initInFlight = false;
    if (!resp || !resp.ok || !resp.current) return;

    const expectedId = resp.current.videoId;
    const urlId = currentVideoIdFromUrl();

    if (urlId && urlId === expectedId) {
      if (lastReportedId !== urlId) {
        lastReportedId = urlId;
        sendMessage({ type: 'VIDEO_STARTED', payload: { videoId: urlId } });
      }
      attemptAutoplay();
      disableYouTubeAutonav();
      startEndedWatch(expectedId);
    }
  });
}

try {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'PLAY_VIDEO') {
      navigateTo(message.payload.videoId);
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });
} catch (e) {
  // Context already invalidated when this script loaded.
}

window.addEventListener('yt-navigate-finish', init);
window.addEventListener('load', init);
init();
