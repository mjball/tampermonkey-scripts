# Tampermonkey scripts

My userscripts for [Tampermonkey](https://www.tampermonkey.net/).

## Scripts

| Script | What it does |
| --- | --- |
| [Email Field Unlocker](scripts/email-field-unlocker.user.js) | Turns email fields into plain text fields so macOS text replacements (like `m@g` → my email address) expand in Chrome, which skips them in `type="email"` fields. Also trims the space the replacement leaves behind. Works on any site: plain HTML pages as well as framework apps, including React 19, which re-applies `type="email"` on every re-render. |
| [NYT Crossword List View](scripts/nyt-crossword-list-view.user.js) | Adds a **List view** button to the NYT crossword web player that shows every clue, Across and Down, as a row with its answer squares laid out horizontally, like the iOS app's list view. Typing still goes to the real puzzle, so checking, pencil, rebus, the timer and saved progress work as usual. In the list, ←/→ move within an answer and ↑/↓ move between clues. |

## Archive

Scripts I don't use anymore, kept for reference.

| Script | What it did |
| --- | --- |
| [Google Photos → Bluesky Bird](archive/google-photos-bluesky-bird.user.js) | A draggable 🦋 tab on Google Photos and SmugMug that posts the current photo to Bluesky with the text "Bird" linking to the photo's share URL. Came over from Arc. v2.10.0. |

## Installing a script

1. In Chrome, go to `chrome://extensions`, click **Details** on Tampermonkey and turn on **Allow User Scripts**.
2. Click the Tampermonkey icon → **Create a new script**, replace the template with the file's contents and save (⌘S).

This repo is private, so Tampermonkey can't install or update scripts straight from GitHub links.
