// ==UserScript==
// @name         NYT Crossword List View (dev loader)
// @namespace    nyt-crossword-list-view-dev
// @version      1.0
// @description  Test harness for NYT Crossword List View: on old puzzles only, loads the newest version from the repo's dev branch on every page load.
// @author       Matt Ball
// @match        https://www.nytimes.com/crosswords/game/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_addElement
// @connect      api.github.com
// @connect      raw.githubusercontent.com
// ==/UserScript==

// NYT Crossword List View — dev loader
//
// Lets changes be tried on a real puzzle without waiting for Tampermonkey's
// update check: on every page load it fetches the newest commit of the `dev`
// branch and runs that copy of the script.
//
// It only acts on puzzles from before 2020 (test puzzles), so the puzzles you
// actually solve keep using the normal installed script. On those old puzzles
// it marks the page so the normal script steps aside and the two don't both
// run.

(() => {
  'use strict';

  if (!/\/crosswords\/game\/[a-z-]+\/(19|200|201)\d/.test(location.pathname)) return;

  const REPO = 'mjball/tampermonkey-scripts';
  const PATH = 'scripts/nyt-crossword-list-view.user.js';
  document.documentElement.setAttribute('data-xwdlv-dev', 'loading');

  const get = (url) =>
    new Promise((resolve, reject) =>
      GM_xmlhttpRequest({
        url,
        headers: { 'Cache-Control': 'no-cache' },
        onload: (r) => (r.status === 200 ? resolve(r.responseText) : reject(new Error(`${r.status} ${url}`))),
        onerror: reject,
      }),
    );

  (async () => {
    // Look up the newest commit so the raw file isn't a cached older copy.
    const sha = JSON.parse(await get(`https://api.github.com/repos/${REPO}/commits/dev`)).sha;
    const code = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/${PATH}`);
    const version = (code.match(/@version\s+(\S+)/) || [])[1] || '?';
    document.documentElement.setAttribute('data-xwdlv-dev', `${version}@${sha.slice(0, 7)}`);
    const run = () => GM_addElement('script', { textContent: code, 'data-xwdlv-dev': '1' });
    if (document.body) run();
    else document.addEventListener('DOMContentLoaded', run, { once: true });
  })().catch((e) => {
    document.documentElement.setAttribute('data-xwdlv-dev', `error: ${e.message}`);
    console.error('[NYT list view dev loader]', e);
  });
})();
