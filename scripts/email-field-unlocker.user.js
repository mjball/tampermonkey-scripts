// ==UserScript==
// @name         Email Field Unlocker
// @namespace    email-field-unlocker
// @version      1.0
// @description  Makes email fields plain text fields so macOS text replacements (like m@g → your address) expand in Chrome.
// @author       Matt Ball
// @match        *://*/*
// @run-at       document-start
// @grant        none
// @sandbox      raw
// ==/UserScript==

// Email Field Unlocker
//
// Chrome on macOS won't expand text replacements (like m@g → you@example.com)
// inside <input type="email">. This makes those fields plain type="text" so
// the replacement works, then trims the trailing space the replacement leaves
// behind (email fields used to hide it for you).
//
// It runs in the page's own JavaScript context ("world": "MAIN") before any
// page script, because frameworks like React 19 re-apply type="email" on every
// re-render. Flipping the field back afterwards resets the cursor to the start
// on each keystroke, so instead we turn "email" into "text" at the moment the
// page sets it.

(() => {
  'use strict';

  const MARK = 'data-email-unlocked';
  const proto = HTMLInputElement.prototype;
  const typeProp = Object.getOwnPropertyDescriptor(proto, 'type');
  const valueProp = Object.getOwnPropertyDescriptor(proto, 'value');
  const nativeSetAttribute = Element.prototype.setAttribute;
  const nativeRemoveAttribute = Element.prototype.removeAttribute;

  const isEmail = (v) => String(v).trim().toLowerCase() === 'email';
  const isOff = (v) => String(v).trim().toLowerCase() === 'off';

  function mark(el) {
    nativeSetAttribute.call(el, MARK, '');
    // Chrome turns off every text substitution in fields marked autocorrect="off".
    if (isOff(el.getAttribute('autocorrect') || '')) nativeRemoveAttribute.call(el, 'autocorrect');
  }

  // Switch a field to text. If you're already typing in it (the script loaded
  // late), put the cursor back at the end instead of letting it jump to the start.
  function toText(el) {
    const wasEmail = typeProp.get.call(el) === 'email';
    typeProp.set.call(el, 'text');
    if (wasEmail && el === document.activeElement) {
      const end = el.value.length;
      el.setSelectionRange(end, end);
    }
  }

  // 1. Page code doing  input.type = 'email'
  Object.defineProperty(proto, 'type', {
    ...typeProp,
    set(v) {
      if (isEmail(v)) { mark(this); toText(this); return; }
      typeProp.set.call(this, v);
    },
  });

  // 2. Page code doing  input.setAttribute('type', 'email')  (or autocorrect="off" later)
  Element.prototype.setAttribute = function (name, value) {
    if (this instanceof HTMLInputElement) {
      const n = String(name).toLowerCase();
      if (n === 'type' && isEmail(value)) { mark(this); toText(this); return; }
      else if (n === 'autocorrect' && isOff(value) && this.hasAttribute(MARK)) return;
    }
    return nativeSetAttribute.call(this, name, value);
  };

  // 3. Fields that arrive as HTML (the page source, innerHTML, etc.)
  function unlock(el) {
    if (!(el instanceof HTMLInputElement) || !isEmail(el.getAttribute('type') || '')) return;
    mark(el);
    toText(el);
  }
  function scan(node) {
    if (!node || !node.querySelectorAll) return;
    unlock(node);
    node.querySelectorAll('input[type]').forEach(unlock);
  }
  new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes') unlock(m.target);
      else m.addedNodes.forEach(scan);
    }
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['type'] });
  scan(document);

  // 4. Trim spaces, then fire an input event so the page's own code
  //    (React, Vue, plain JS…) picks up the cleaned-up value.
  function trim(el) {
    const trimmed = el.value.trim();
    if (trimmed === el.value) return;
    valueProp.set.call(el, trimmed);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // Ordinary keystrokes are left alone (trimming mid-typing could interfere
  // with the replacement itself). Anything bigger, like a text replacement,
  // paste or autofill, gets tidied up right after it lands.
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !el.hasAttribute(MARK)) return;
    if (e.inputType === 'insertText' && (e.data || '').length <= 1) return;
    setTimeout(() => trim(el), 0);
  }, true);

  // Backstop: trim when you leave the field, before the site validates it.
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (el instanceof HTMLInputElement && el.hasAttribute(MARK)) trim(el);
  }, true);
})();
