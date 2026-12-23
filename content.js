const param = (key) => new URLSearchParams(window.location.search).get(key);

function getCurrentVideoInfo() {
  const videoId = param('v');
  if (!videoId) return null;

  const video = document.querySelector('video');
  const timestamp = video ? Math.floor(video.currentTime) : 0;
  const playlistId = param('list');
  const playlistIndex = param('index');

  const titleEl =
    document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ||
    document.querySelector('#title h1') ||
    document.querySelector('h1.title');
  const videoTitle = titleEl
    ? titleEl.textContent.trim()
    : document.title.replace(' - YouTube', '').trim();

  // YouTube's playlist panel DOM has changed several times; try all known variants.
  const playlistTitleEl =
    // Current (2024-2025): engaged playlist panel header
    document.querySelector('ytd-playlist-panel-renderer #header-contents .title') ||
    document.querySelector('ytd-playlist-panel-renderer yt-formatted-string.title') ||
    document.querySelector('ytd-playlist-panel-renderer #playlist-title') ||
    // Sidebar panel used on some layouts
    document.querySelector('#below ytd-playlist-panel-renderer #playlist-title') ||
    document.querySelector('#below #playlist #header-contents #title') ||
    document.querySelector('#playlist-action-menu .title') ||
    // Older layouts
    document.querySelector('div#playlist h3') ||
    document.querySelector('.playlist-title') ||
    // Fallback: any .title inside the playlist panel
    document.querySelector('ytd-playlist-panel-renderer .title');
  const playlistName = playlistTitleEl ? playlistTitleEl.textContent.trim() : null;

  const videoUrl = `https://www.youtube.com/watch?v=${videoId}${playlistId ? `&list=${playlistId}` : ''}${playlistIndex ? `&index=${playlistIndex}` : ''}`;
  const playlistUrl = playlistId ? `https://www.youtube.com/playlist?list=${playlistId}` : null;

  return {
    videoId,
    videoTitle,
    videoUrl,
    timestamp,
    playlistId: playlistId || null,
    playlistUrl,
    playlistName: playlistName || null,
    playlistIndex: playlistIndex ? parseInt(playlistIndex, 10) : null,
    dateSaved: new Date().toISOString(),
  };
}

async function saveProgress(info) {
  if (!info.playlistId) return;
  const trackedKey = `tracked_${info.playlistId}`;
  const tracked = await chrome.storage.local.get(trackedKey);
  if (!tracked[trackedKey]) return;

  const key = `playlist_${info.playlistId}`;
  const existing = await chrome.storage.local.get(key);
  const entry = {
    ...(existing[key] || {}),
    ...info,
    dateSaved: new Date().toISOString(),
    pinned: existing[key]?.pinned || false,
  };
  await chrome.storage.local.set({ [key]: entry });
}

async function isTracked(playlistId) {
  const result = await chrome.storage.local.get(`tracked_${playlistId}`);
  return !!result[`tracked_${playlistId}`];
}

async function trackPlaylist(info) {
  await chrome.storage.local.set({ [`tracked_${info.playlistId}`]: true });
  const key = `playlist_${info.playlistId}`;
  const existing = (await chrome.storage.local.get(key))[key] || {};
  await chrome.storage.local.set({
    [key]: { ...existing, ...info, dateSaved: new Date().toISOString(), pinned: existing.pinned || false },
  });
}

async function stopTracking(playlistId) {
  await chrome.storage.local.remove(`tracked_${playlistId}`);
}

// ─── In-page track button ─────────────────────────────────────────────────────

const BUTTON_ID = 'pps-track-btn';
const STYLE_ID  = 'pps-styles';

const SVG_BOOKMARK = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
  <path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15l-5-2.18L7 18V5h10v13z"/>
</svg>`;

const SVG_BOOKMARK_FILLED = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
  <path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z"/>
</svg>`;

// Right-side player control bar — ordered by specificity preference.
// YouTube wraps the right controls (CC, settings, miniplayer, theatre, fullscreen)
// in .ytp-right-controls; we insert just before the first child so the button
// appears to the left of CC / settings.
const PLAYER_RIGHT_CONTROLS_SELECTORS = [
  '.ytp-right-controls',
];

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    /* ── PPS player button ─────────────────────────────────────── */
    #${BUTTON_ID} {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: none;
      border: none;
      cursor: pointer;
      /* Fill the bar's height so flex centering works; width matches sibling buttons */
      width: 48px;
      height: 100%;
      padding: 0;
      margin: 0;
      color: #fff;
      opacity: 0.9;
      transition: opacity 0.1s;
      flex-shrink: 0;
      vertical-align: unset;
    }
    #${BUTTON_ID}:hover {
      opacity: 1;
    }
    #${BUTTON_ID}.pps-tracked {
      color: #3ea6ff;
      opacity: 1;
    }
    #${BUTTON_ID} svg {
      width: 22px;
      height: 22px;
      fill: currentColor;
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);
}

function setButtonState(btn, tracked) {
  btn.title = tracked ? 'Playlist Tracked — click to stop' : 'Track Playlist';
  btn.setAttribute('aria-label', btn.title);
  btn.innerHTML = tracked ? SVG_BOOKMARK_FILLED : SVG_BOOKMARK;
  btn.classList.toggle('pps-tracked', tracked);
}

function findPlayerRightControls() {
  for (const sel of PLAYER_RIGHT_CONTROLS_SELECTORS) {
    const el = document.querySelector(sel);
    if (el) return el;
  }
  return null;
}

// Guard: skip Shorts (/shorts/) and pages without a playlist param.
function shouldInject() {
  if (window.location.pathname.startsWith('/shorts/')) return false;
  if (!param('list')) return false;
  return true;
}

let retryTimer = null;

async function injectTrackButton() {
  clearTimeout(retryTimer);

  // Always clean up any existing button first.
  document.getElementById(BUTTON_ID)?.remove();

  if (!shouldInject()) return;

  const rightControls = findPlayerRightControls();
  if (!rightControls) {
    // Player not ready yet — retry shortly.
    retryTimer = setTimeout(injectTrackButton, 600);
    return;
  }

  injectStyles();

  const playlistId = param('list');
  const tracked = await isTracked(playlistId);

  const btn = document.createElement('button');
  btn.id = BUTTON_ID;
  btn.className = 'ytp-button'; // inherit YouTube's base control-button class
  setButtonState(btn, tracked);

  btn.addEventListener('click', async () => {
    const info = getCurrentVideoInfo();
    if (!info?.playlistId) return;
    const nowTracked = btn.classList.contains('pps-tracked');
    if (nowTracked) {
      await stopTracking(info.playlistId);
    } else {
      await trackPlaylist(info);
    }
    setButtonState(btn, !nowTracked);
  });

  // Insert as the first child of .ytp-right-controls so it sits to the
  // left of CC / settings / miniplayer / theatre / fullscreen.
  rightControls.insertBefore(btn, rightControls.firstChild);
}

// ─── Navigation & lifecycle ───────────────────────────────────────────────────

window.addEventListener('yt-navigate-finish', injectTrackButton);

if (document.readyState === 'complete') {
  injectTrackButton();
} else {
  window.addEventListener('load', injectTrackButton);
}

// ─── Message listener ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'GET_VIDEO_INFO') {
    sendResponse({ info: getCurrentVideoInfo() });
    return true;
  }

  if (message.action === 'AUTO_SAVE') {
    const info = getCurrentVideoInfo();
    if (info?.playlistId && info.timestamp > 5) {
      saveProgress(info).then(() => sendResponse({ saved: true }));
    } else {
      sendResponse({ saved: false });
    }
    return true;
  }

  // Keeps the in-page button in sync when tracking state changes via the popup.
  if (message.action === 'TRACKING_CHANGED') {
    const btn = document.getElementById(BUTTON_ID);
    if (btn && param('list') === message.playlistId) {
      setButtonState(btn, message.tracked);
    }
    sendResponse({});
    return true;
  }
});
