// ─── Utilities ────────────────────────────────────────────────────────────────

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function storageKey(entry) {
  return entry.playlistId ? `playlist_${entry.playlistId}` : `video_${entry.videoId}`;
}

function resumeUrl(entry) {
  const url = new URL(entry.videoUrl);
  url.searchParams.set('t', entry.timestamp);
  return url.toString();
}

// ─── Storage ──────────────────────────────────────────────────────────────────

async function loadAllEntries() {
  const data = await chrome.storage.local.get(null);
  return Object.entries(data)
    .filter(([k]) => k.startsWith('playlist_') || k.startsWith('video_'))
    .map(([, v]) => v)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.dateSaved) - new Date(a.dateSaved);
    });
}

async function loadTrackedIds() {
  const data = await chrome.storage.local.get(null);
  return Object.entries(data)
    .filter(([k]) => k.startsWith('tracked_'))
    .map(([k]) => k.replace('tracked_', ''));
}

async function saveEntry(info) {
  const key = info.playlistId ? `playlist_${info.playlistId}` : `video_${info.videoId}`;
  const existing = (await chrome.storage.local.get(key))[key] || {};
  await chrome.storage.local.set({
    [key]: { ...existing, ...info, dateSaved: new Date().toISOString(), pinned: existing.pinned || false },
  });
}

async function stopTracking(playlistId) {
  await chrome.storage.local.remove(`tracked_${playlistId}`);
}

async function isTracked(playlistId) {
  const result = await chrome.storage.local.get(`tracked_${playlistId}`);
  return !!result[`tracked_${playlistId}`];
}

// Notify content scripts so the in-page button stays in sync.
async function broadcastTrackingChange(playlistId, tracked) {
  const tabs = await chrome.tabs.query({ url: 'https://www.youtube.com/watch*' });
  for (const tab of tabs) {
    chrome.tabs.sendMessage(tab.id, { action: 'TRACKING_CHANGED', playlistId, tracked }).catch(() => {});
  }
}

// ─── Settings ─────────────────────────────────────────────────────────────────

async function loadSettings() {
  const { autoSaveEnabled = true, autoSaveInterval = 60 } =
    await chrome.storage.local.get(['autoSaveEnabled', 'autoSaveInterval']);
  return { autoSaveEnabled, autoSaveInterval };
}

async function saveSettings(settings) {
  await chrome.storage.local.set(settings);
}

// ─── Theme ────────────────────────────────────────────────────────────────────

function applyTheme(dark) {
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}

async function loadTheme() {
  const { darkMode } = await chrome.storage.local.get('darkMode');
  applyTheme(!!darkMode);
  return !!darkMode;
}

async function toggleTheme(current) {
  const next = !current;
  await chrome.storage.local.set({ darkMode: next });
  applyTheme(next);
  return next;
}

// ─── Export / Import ──────────────────────────────────────────────────────────

async function exportData() {
  const entries = await loadAllEntries();
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `playlist-progress-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const entries = JSON.parse(e.target.result);
        if (!Array.isArray(entries)) throw new Error('Invalid format');
        const toSave = {};
        for (const entry of entries) {
          const key = entry.playlistId ? `playlist_${entry.playlistId}` : `video_${entry.videoId}`;
          toSave[key] = entry;
        }
        await chrome.storage.local.set(toSave);
        resolve(entries.length);
      } catch (err) {
        reject(err);
      }
    };
    reader.readAsText(file);
  });
}

// ─── Render ───────────────────────────────────────────────────────────────────

let searchQuery = '';

function buildEntryCard(entry, isTrackedPlaylist = false) {
  const key = storageKey(entry);
  const pinLabel = entry.pinned ? 'Unpin' : 'Pin';
  const pinIcon = entry.pinned ? '📌' : '📍';

  if (isTrackedPlaylist) {
    return `
      <div class="entry-card tracked-card" data-key="${key}">
        <div class="entry-header">
          <span class="entry-badge badge-tracked">▶ Tracked</span>
          <button class="btn-icon pin-btn" data-key="${key}" title="${pinLabel}">${pinIcon}</button>
        </div>
        <div class="entry-title" title="${entry.playlistName || entry.videoTitle || ''}">${entry.playlistName || 'Unknown playlist'}</div>
        <div class="entry-playlist">${entry.videoTitle || 'No video saved yet'}</div>
        <div class="entry-meta">
          <span class="timestamp">⏱ ${formatTime(entry.timestamp || 0)}</span>
          <span class="date">🗓 ${formatDate(entry.dateSaved)}</span>
        </div>
        <div class="entry-actions">
          <button class="btn btn-resume" data-url="${resumeUrl(entry)}">Resume</button>
          <button class="btn btn-ghost btn-sm stop-track-btn" data-playlist-id="${entry.playlistId}">Stop Tracking</button>
          <button class="btn btn-delete" data-key="${key}">Delete</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="entry-card ${entry.pinned ? 'pinned' : ''}" data-key="${key}">
      <div class="entry-header">
        <span class="entry-badge ${entry.playlistId ? 'badge-playlist' : 'badge-video'}">
          ${entry.playlistId ? '▶ Playlist' : '▶ Video'}
        </span>
        <button class="btn-icon pin-btn" data-key="${key}" title="${pinLabel}">${pinIcon}</button>
      </div>
      <div class="entry-title" title="${entry.videoTitle || ''}">${entry.videoTitle || 'Unknown video'}</div>
      ${entry.playlistName ? `<div class="entry-playlist">${entry.playlistName}</div>` : ''}
      <div class="entry-meta">
        <span class="timestamp">⏱ ${formatTime(entry.timestamp)}</span>
        <span class="date">🗓 ${formatDate(entry.dateSaved)}</span>
      </div>
      <div class="entry-actions">
        <button class="btn btn-resume" data-url="${resumeUrl(entry)}">Resume</button>
        <button class="btn btn-delete" data-key="${key}">Delete</button>
      </div>
    </div>
  `;
}

function attachCardListeners(container) {
  container.querySelectorAll('.btn-resume').forEach((btn) => {
    btn.addEventListener('click', () => chrome.tabs.create({ url: btn.dataset.url }));
  });

  container.querySelectorAll('.btn-delete').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await chrome.storage.local.remove(btn.dataset.key);
      await refresh();
    });
  });

  container.querySelectorAll('.pin-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.key;
      const stored = (await chrome.storage.local.get(key))[key];
      if (stored) {
        stored.pinned = !stored.pinned;
        await chrome.storage.local.set({ [key]: stored });
        await refresh();
      }
    });
  });

  container.querySelectorAll('.stop-track-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await stopTracking(btn.dataset.playlistId);
      await broadcastTrackingChange(btn.dataset.playlistId, false);
      await refresh();
    });
  });
}

async function renderAll() {
  const entries = await loadAllEntries();
  const trackedIds = await loadTrackedIds();

  const tracked = entries.filter((e) => e.playlistId && trackedIds.includes(e.playlistId));
  const nonTracked = entries.filter((e) => !e.playlistId || !trackedIds.includes(e.playlistId));

  const q = searchQuery.toLowerCase();
  const filterFn = (e) => !q || (e.videoTitle || '').toLowerCase().includes(q) || (e.playlistName || '').toLowerCase().includes(q);

  const filteredTracked = tracked.filter(filterFn);
  const filteredNonTracked = nonTracked.filter(filterFn);

  const trackedSection = document.getElementById('tracked-section');
  const trackedList = document.getElementById('tracked-list');
  const videosSection = document.getElementById('videos-section');
  const entriesList = document.getElementById('entries-list');
  const empty = document.getElementById('empty-state');

  if (filteredTracked.length > 0) {
    trackedSection.classList.remove('hidden');
    trackedList.classList.remove('hidden');
    trackedList.innerHTML = filteredTracked.map((e) => buildEntryCard(e, true)).join('');
    attachCardListeners(trackedList);
  } else {
    trackedSection.classList.add('hidden');
    trackedList.classList.add('hidden');
    trackedList.innerHTML = '';
  }

  if (filteredNonTracked.length > 0) {
    videosSection.classList.remove('hidden');
    entriesList.innerHTML = filteredNonTracked.map((e) => buildEntryCard(e, false)).join('');
    attachCardListeners(entriesList);
  } else {
    videosSection.classList.add('hidden');
    entriesList.innerHTML = '';
  }

  const totalVisible = filteredTracked.length + filteredNonTracked.length;
  empty.classList.toggle('hidden', totalVisible > 0);
  updateCount(entries);
}

async function refresh() {
  await renderAll();
}

function updateCount(entries) {
  const badge = document.getElementById('count-badge');
  badge.textContent = entries.length ? `${entries.length} saved` : '';
}

// ─── Status messages ──────────────────────────────────────────────────────────

function showStatus(msg, type = 'success') {
  const el = document.getElementById('status-msg');
  el.textContent = msg;
  el.className = `status-msg status-${type}`;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2500);
}

// ─── Init ─────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  let darkMode = await loadTheme();

  const settings = await loadSettings();
  const autoSaveToggle = document.getElementById('auto-save-toggle');
  const intervalSelect = document.getElementById('interval-select');
  const intervalRow = document.getElementById('interval-row');

  autoSaveToggle.checked = settings.autoSaveEnabled;
  intervalSelect.value = String(settings.autoSaveInterval);
  intervalRow.style.opacity = settings.autoSaveEnabled ? '1' : '0.4';
  intervalRow.style.pointerEvents = settings.autoSaveEnabled ? '' : 'none';

  autoSaveToggle.addEventListener('change', async () => {
    const enabled = autoSaveToggle.checked;
    await saveSettings({ autoSaveEnabled: enabled });
    intervalRow.style.opacity = enabled ? '1' : '0.4';
    intervalRow.style.pointerEvents = enabled ? '' : 'none';
  });

  intervalSelect.addEventListener('change', async () => {
    await saveSettings({ autoSaveInterval: parseInt(intervalSelect.value, 10) });
  });

  let settingsOpen = false;
  document.getElementById('settings-toggle').addEventListener('click', () => {
    settingsOpen = !settingsOpen;
    document.getElementById('settings-panel').classList.toggle('hidden', !settingsOpen);
  });

  await refresh();

  document.getElementById('save-btn').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url?.includes('youtube.com/watch')) {
      showStatus('Open a YouTube video first.', 'error');
      return;
    }

    let info;
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'GET_VIDEO_INFO' });
      info = response?.info;
    } catch {
      showStatus('Could not connect to the YouTube tab.', 'error');
      return;
    }

    if (!info) {
      showStatus('No video detected on this page.', 'error');
      return;
    }

    if (info.playlistId && !(await isTracked(info.playlistId))) {
      showStatus('Track this playlist first (use the bookmark on the page).', 'error');
      return;
    }

    await saveEntry(info);
    showStatus('Progress saved!');
    await refresh();
  });

  document.getElementById('search-input').addEventListener('input', async (e) => {
    searchQuery = e.target.value.trim();
    await refresh();
  });

  const themeBtn = document.getElementById('theme-toggle');
  themeBtn.textContent = darkMode ? '☀️' : '🌙';
  themeBtn.addEventListener('click', async () => {
    darkMode = await toggleTheme(darkMode);
    themeBtn.textContent = darkMode ? '☀️' : '🌙';
  });

  document.getElementById('export-btn').addEventListener('click', exportData);
  document.getElementById('import-btn').addEventListener('click', () => document.getElementById('import-file').click());
  document.getElementById('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const count = await importData(file);
      showStatus(`Imported ${count} entries.`);
      await refresh();
    } catch {
      showStatus('Import failed — invalid file.', 'error');
    }
    e.target.value = '';
  });
});
