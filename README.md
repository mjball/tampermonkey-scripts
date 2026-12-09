# Tampermonkey scripts

My userscripts for [Tampermonkey](https://www.tampermonkey.net/).

## Scripts

| Script | What it does |
| --- | --- |
| [Email Field Unlocker](scripts/email-field-unlocker.user.js) | Turns email fields into plain text fields so macOS text replacements (like `m@g` → my email address) expand in Chrome, which skips them in `type="email"` fields. Also trims the space the replacement leaves behind. Works on any site: plain HTML pages as well as framework apps, including React 19, which re-applies `type="email"` on every re-render. |
| [Give Cmd-Shift-C Back to the Browser](scripts/github-disable-cmd-shift-c.user.js) | Turns off the Cmd-Shift-C shortcut on GitHub, which copies a file's raw content, and in Google Docs, which shows the word count, so Cmd-Shift-C does whatever the browser binds it to. Runs on github.com and Google Docs documents. |
| [NYT Crossword List View](scripts/nyt-crossword-list-view.user.js) | Adds a **List view** button to the NYT crossword web player that shows every clue, Across and Down, as a row with its answer squares laid out horizontally, like the iOS app's list view. Typing still goes to the real puzzle, so checking, pencil, rebus, the timer and saved progress work as usual. In the list, ←/→ move within an answer and ↑/↓ move between clues. |
| [YouTube Always Theater Mode](scripts/youtube-theater-mode.user.js) | Opens every YouTube video in theater mode. YouTube keeps that setting in a session cookie, so it resets whenever the browser quits (and per Space in Crest). This re-saves the cookie with a one-year expiry on every visit, and clicks the player's theater button if a video still opens in the default view. Pressing T still switches one video back. |

## Archive

Scripts I don't use anymore, kept for reference.

| Script | What it did |
| --- | --- |
| [Google Photos → Bluesky Bird](archive/google-photos-bluesky-bird.user.js) | A draggable 🦋 tab on Google Photos and SmugMug that posts the current photo to Bluesky with the text "Bird" linking to the photo's share URL. Came over from Arc. v2.10.0. |

## Installing a script

1. In Chrome, go to `chrome://extensions`, click **Details** on Tampermonkey and turn on **Allow User Scripts**.
2. Open the script's raw link. Tampermonkey shows its install page; click **Install**.
   - Give Cmd-Shift-C Back to the Browser: https://raw.githubusercontent.com/mjball/tampermonkey-scripts/main/scripts/github-disable-cmd-shift-c.user.js
   - NYT Crossword List View: https://raw.githubusercontent.com/mjball/tampermonkey-scripts/main/scripts/nyt-crossword-list-view.user.js
   - YouTube Always Theater Mode: https://raw.githubusercontent.com/mjball/tampermonkey-scripts/main/scripts/youtube-theater-mode.user.js

Scripts with `@updateURL` pointing at their raw link on `main` update themselves: bump `@version`, merge to `main`, and Tampermonkey picks it up on its next update check (or right away from Tampermonkey → Utilities → Check for userscript updates).
