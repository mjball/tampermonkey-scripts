// ==UserScript==
// @name         Give Cmd-Shift-C Back to the Browser
// @namespace    github-disable-cmd-shift-c
// @version      1.2
// @description  Turns off the Cmd-Shift-C shortcut on GitHub ("copy raw file content") and Google Docs ("word count") so the browser's own Cmd-Shift-C works there.
// @author       Matt Ball
// @match        https://github.com/*
// @match        https://docs.google.com/document/*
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

  const stopCmdShiftC = (event) => {
    // Skip preventDefault so the browser still runs its own Cmd-Shift-C.
    if (isCmdShiftC(event)) event.stopImmediatePropagation();
  };

  const guardWindow = (win) => win.addEventListener('keydown', stopCmdShiftC, true);

  const sameOriginWindowOf = (iframe) => {
    try {
      return iframe.contentWindow && iframe.contentWindow.document ? iframe.contentWindow : null;
    } catch {
      return null;
    }
  };

  // Google Docs takes keystrokes in a same-origin about:blank iframe, out of reach of the top window's listener.
  const guardIframe = (iframe) => {
    const win = sameOriginWindowOf(iframe);
    if (win) guardWindow(win);
  };

  const guardIframesIn = (node) => {
    if (node instanceof HTMLIFrameElement) guardIframe(node);
    else if (node.querySelectorAll) node.querySelectorAll('iframe').forEach(guardIframe);
  };

  guardWindow(window);

  if (location.hostname !== 'docs.google.com') return;

  new MutationObserver((mutations) => {
    for (const mutation of mutations) mutation.addedNodes.forEach(guardIframesIn);
  }).observe(document, { childList: true, subtree: true });

  document.addEventListener('load', (event) => {
    if (event.target instanceof HTMLIFrameElement) guardIframe(event.target);
  }, true);
})();
