# PlaylistKeeper

![PlaylistKeeper Banner](screenshots/banner.jpeg)

A lightweight Chrome extension that helps you keep your place in YouTube playlists. Track a playlist, save your current video and timestamp, and jump back to the exact point where you stopped.


## Features

- **Track YouTube playlists** — use the bookmark button added to the YouTube video player's controls.
- **Save playback progress** — save the current video and timestamp manually, or let Auto Save do it for you.
- **Resume where you left off** — reopen a saved video at its stored timestamp.
- **Automatic saving** — choose an interval of 30 seconds, 60 seconds, 120 seconds, or 5 minutes.
- **Manage saved progress** — search entries, pin important ones, delete entries, or stop tracking a playlist.
- **Import and export** — back up saved entries to a JSON file and import them later.
- **Dark and light themes** — switch the popup appearance.
- **Local storage** — saved progress and settings are stored using Chrome's local extension storage.

## Installation

This project can be loaded as an unpacked extension in Chrome or another Chromium-based browser that supports Manifest V3.

1. Download or clone this repository.
2. Make sure the project contains the files listed in [Project structure](#project-structure), including the `icons` directory referenced by `manifest.json`.
3. Open `chrome://extensions` in your browser.
4. Turn on **Developer mode**.
5. Select **Load unpacked**.
6. Choose the project folder containing `manifest.json`.

The extension should now appear in your browser's extensions list.

## How to use

### Track a playlist

1. Open a YouTube video that belongs to a playlist.
2. Find the bookmark button added to the YouTube player's control bar.
3. Click it to start tracking that playlist. The button changes appearance when tracking is enabled.
4. Play the video as usual. The extension can periodically save your current video and playback position.

Click the bookmark button again to stop tracking.

### Save and resume manually

1. Open a YouTube video.
2. Click the extension icon.
3. Select **Save Current Position**.
4. Find the saved entry in the popup and click **Resume** whenever you want to continue.

For a video that belongs to a playlist, tracking must be enabled before saving its position through the popup.

### Manage your entries

In the extension popup, you can:

- Search saved videos and playlists.
- Pin or unpin entries.
- Resume an entry.
- Delete an entry.
- Stop tracking a playlist.
- Export saved entries as JSON.
- Import entries from a previously exported JSON file.
- Change the theme and Auto Save settings.

## Auto Save settings

Auto Save is enabled by default. You can turn it off or change its interval in the popup's Settings panel.

Available intervals:

| Interval | Description |
| :--- | :--- |
| 30 seconds | Frequent progress updates |
| 60 seconds | Default interval |
| 120 seconds | Less frequent updates |
| 5 minutes | Occasional updates |

Auto Save checks open YouTube watch tabs and asks the content script to save progress for tracked playlists. It only saves when a playlist is tracked and the playback position is greater than five seconds.

## Project structure

```text
playlist-keeper/
├── manifest.json
├── background.js
├── content.js
├── popup.html
├── popup.css
├── popup.js
├── README.md
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── screenshots/
    └── banner.jpeg
