// ==UserScript==
// @name         GitHub: Disable Cmd-Shift-C
// @namespace    github-disable-cmd-shift-c
// @version      1.0
// @description  Turns off GitHub's Cmd-Shift-C "copy raw file content" shortcut so the browser's own Cmd-Shift-C works on GitHub.
// @author       Matt Ball
// @match        https://github.com/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/mjball/tampermonkey-scripts/main/scripts/github-disable-cmd-shift-c.user.js
// @downloadURL  https://raw.githubusercontent.com/mjball/tampermonkey-scripts/main/scripts/github-disable-cmd-shift-c.user.js
// ==/UserScript==

(() => {
  'use strict';

  const isCmdShiftC = (event) =>
    event.metaKey && event.shiftKey && !event.altKey && !event.ctrlKey &&
    (event.key === 'c' || event.key === 'C');

  window.addEventListener('keydown', (event) => {
    // Skip preventDefault so the browser still runs its own Cmd-Shift-C.
    if (isCmdShiftC(event)) event.stopImmediatePropagation();
  }, true);
})();
