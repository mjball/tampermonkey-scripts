// ==UserScript==
// @name         YouTube Always Theater Mode
// @namespace    youtube-theater-mode
// @version      1.1
// @description  Opens every YouTube video in theater mode, even after the browser forgets the setting.
// @author       Matt Ball
// @match        https://www.youtube.com/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/mjball/tampermonkey-scripts/main/scripts/youtube-theater-mode.user.js
// @downloadURL  https://raw.githubusercontent.com/mjball/tampermonkey-scripts/main/scripts/youtube-theater-mode.user.js
// ==/UserScript==

// YouTube Always Theater Mode
//
// YouTube remembers theater mode in a cookie named "wide", but saves it as a
// session cookie, so it's gone every time the browser quits. Browsers that
// keep separate cookies per profile or Space (like Crest) lose it even faster.
//
// This does two things:
// 1. On every visit, re-saves the cookie with a one-year expiry, so YouTube
//    builds the watch page in theater mode to begin with.
// 2. As a backup, if a video still opens in the default view, it presses the
//    player's own theater button once. YouTube is a single-page app, so this
//    runs after every in-site navigation, not just full page loads.
//
// Pressing T (or the player's button) still switches a video back to the
// default view; the next video opens in theater mode again.

(() => {
  'use strict';

  const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
  const expires = new Date(Date.now() + ONE_YEAR_MS).toUTCString();
  document.cookie = `wide=1; expires=${expires}; path=/; domain=.youtube.com`;

  let lastHandledUrl = null;

  function ensureTheater() {
    if (!location.pathname.startsWith('/watch')) return;
    if (lastHandledUrl === location.href) return;
    lastHandledUrl = location.href;

    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      const page = document.querySelector('ytd-watch-flexy');
      const button = document.querySelector('#movie_player .ytp-size-button');
      if (page && button) {
        clearInterval(timer);
        if (!page.hasAttribute('theater') && !page.hasAttribute('fullscreen')) {
          button.click();
        }
      } else if (attempts >= 40) {
        clearInterval(timer); // give up after about 10 seconds
      }
    }, 250);
  }

  document.addEventListener('yt-navigate-finish', ensureTheater);
  document.addEventListener('DOMContentLoaded', ensureTheater);
})();
