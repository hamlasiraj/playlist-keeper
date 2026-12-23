const ALARM_NAME = 'autoSave';

chrome.runtime.onInstalled.addListener(async () => {
  await ensureAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarm();
});

async function ensureAlarm() {
  const { autoSaveEnabled = true, autoSaveInterval = 60 } = await chrome.storage.local.get(['autoSaveEnabled', 'autoSaveInterval']);
  const periodInMinutes = autoSaveInterval / 60;
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (existing) await chrome.alarms.clear(ALARM_NAME);
  if (autoSaveEnabled) {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes });
  }
}

chrome.storage.onChanged.addListener((changes) => {
  if ('autoSaveEnabled' in changes || 'autoSaveInterval' in changes) {
    ensureAlarm();
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  const { autoSaveEnabled = true } = await chrome.storage.local.get('autoSaveEnabled');
  if (!autoSaveEnabled) return;

  const tabs = await chrome.tabs.query({ url: 'https://www.youtube.com/watch*' });
  for (const tab of tabs) {
    try {
      await chrome.tabs.sendMessage(tab.id, { action: 'AUTO_SAVE' });
    } catch {}
  }
});
