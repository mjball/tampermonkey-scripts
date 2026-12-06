// ==UserScript==
// @name         Google Photos → Bluesky Bird (🦋 edge-tab peek + snap + draggable)
// @namespace    matt-bird-tools
// @version      2.10.0
// @description  🦋 edge pill. Post current Google Photos OR SmugMug photo to Bluesky. Text is always "Bird" and is a clickable link to the share URL. Google Photos: auto-detect share link via share dialog. SmugMug: uses current page URL as share link (v1).
// @author       Matt Ball
// @match        https://photos.google.com/*
// @match        https://mattball.smugmug.com/*
// @match        https://*.smugmug.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// ==/UserScript==

(() => {
    "use strict";

    // =========================
    // CONFIG
    // =========================
    const BSKY_PDS = "https://bsky.social";
    const POST_TEXT = "Bird";
    const SHARE_PREFIX = "https://photos.app.goo.gl/";
    const SHARE_RE = /https:\/\/photos\.app\.goo\.gl\/[A-Za-z0-9_-]+/g;
    const SMUGMUG_HOST_RE = /(^|\.)smugmug\.com$/i;

    const POS_KEY = "mb_panel_pos_v2_9";
    const TAB_POS_KEY = "mb_tab_pos_v2_9"; // {x,y,edge}
    const COLLAPSED_KEY = "mb_collapsed_v2_9";
    const DIAG_KEY = "mb_diag_enabled_v2_9";
    const AUTO_OPEN_POST_KEY = "mb_auto_open_post_v2_9";

    // Peek amount off-screen in px (how much is hidden)
    const TAB_PEEK = 32;

    // Collapsed pill sizes
    const TAB_SIZE = {
        v: { w: 44, h: 44 }, // vertical pill (left/right)
        h: { w: 44, h: 44 }, // horizontal pill (top/bottom)
    };

    const UI = {
        panelBg: "#ffffff",
        panelBorder: "#111111",
        panelShadow: "0 12px 34px rgba(0,0,0,0.28)",
        titleText: "#111111",
        subtleText: "#333333",
        labelText: "#111111",
        inputBg: "#ffffff",
        inputText: "#111111",
        inputBorder: "#111111",
        placeholderText: "#555555",
        btnBg: "#111111",
        btnText: "#ffffff",
        btnBorder: "#111111",
        btnGhostBg: "#ffffff",
        btnGhostText: "#111111",
        btnGhostBorder: "#111111",
        dangerBg: "rgba(150,0,0,0.92)",
        okBg: "rgba(0,110,40,0.92)",
        infoBg: "rgba(0,0,0,0.85)",
        warnBg: "rgba(120,80,0,0.92)",
        waitBg: "rgba(10, 60, 140, 0.92)",
    };

    // =========================
    // HELPERS
    // =========================
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    function setStyle(node, styleObj) {
        Object.assign(node.style, styleObj);
        return node;
    }

    function mk(tag, opts = {}) {
        const n = document.createElement(tag);
        if (opts.id) n.id = opts.id;
        if (opts.className) n.className = opts.className;
        if (opts.type) n.type = opts.type;
        if (opts.placeholder) n.placeholder = opts.placeholder;
        if (opts.readOnly != null) n.readOnly = !!opts.readOnly;
        if (opts.value != null) n.value = String(opts.value);
        if (opts.title) n.title = opts.title;
        if (opts.text != null) n.textContent = String(opts.text);
        if ("innerHTML" in opts) throw new Error("innerHTML not allowed.");
        return n;
    }

    function append(parent, ...children) {
        for (const c of children) parent.appendChild(c);
        return parent;
    }

    function clamp(n, lo, hi) {
        return Math.max(lo, Math.min(hi, n));
    }

    function norm(s) {
        return String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    }

    function isSmugMugHost(hostname) {
        const h = String(hostname || "").trim().toLowerCase();
        return SMUGMUG_HOST_RE.test(h) || h === "mattball.smugmug.com";
    }

    function normalizeUrl(u) {
        try {
            const url = new URL(String(u || ""), window.location.origin);
            url.hash = "";
            ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].forEach((k) => url.searchParams.delete(k));
            return url.toString();
        } catch {
            return String(u || "").trim();
        }
    }

    function looksLikeShareLink(s) {
        const t = String(s || "").trim();
        if (!t) return false;
        if (t.startsWith(SHARE_PREFIX)) return true; // Google Photos short share
        try {
            const u = new URL(t);
            return isSmugMugHost(u.hostname);
        } catch {
            return false;
        }
    }

    function extractFirstShareLinkFromString(s) {
        const m = String(s || "").match(SHARE_RE);
        return m && m[0] ? m[0] : null;
    }

    function toast(msg, kind = "info") {
        const el = document.createElement("div");
        el.textContent = msg;
        const bg =
              kind === "error" ? UI.dangerBg :
        kind === "ok" ? UI.okBg :
        kind === "warn" ? UI.warnBg :
        kind === "wait" ? UI.waitBg :
        UI.infoBg;

        Object.assign(el.style, {
            position: "fixed",
            top: "16px",
            right: "16px",
            zIndex: 999999,
            padding: "10px 12px",
            background: bg,
            color: "#fff",
            borderRadius: "12px",
            fontSize: "13px",
            maxWidth: "780px",
            boxShadow: "0 6px 24px rgba(0,0,0,0.25)",
            lineHeight: "1.25",
            whiteSpace: "pre-wrap",
        });

        document.body.appendChild(el);
        setTimeout(() => el.remove(), kind === "error" ? 10000 : 4200);
    }

    // “Real-ish” click
    function trustedClick(el) {
        if (!el) return false;
        try {
            el.scrollIntoView?.({ block: "center", inline: "center" });
            el.focus?.({ preventScroll: true });
        } catch {}

        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;

        const opts = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy };

        const pe = (type) => {
            try { el.dispatchEvent(new PointerEvent(type, { ...opts, pointerId: 1, pointerType: "mouse", isPrimary: true })); }
            catch { /* ignore */ }
        };
        const me = (type) => el.dispatchEvent(new MouseEvent(type, opts));

        try {
            pe("pointerdown");
            me("mousedown");
            pe("pointerup");
            me("mouseup");
            me("click");
            return true;
        } catch {
            try { el.click(); return true; } catch { return false; }
        }
    }

    // Facets (make "Bird" clickable)
    function utf8ByteLen(s) {
        return new TextEncoder().encode(s).length;
    }
    function buildSingleLinkFacet(text, url) {
        return [{
            index: { byteStart: 0, byteEnd: utf8ByteLen(text) },
            features: [{ $type: "app.bsky.richtext.facet#link", uri: url }],
        }];
    }

    // =========================
    // SETTINGS (stored)
    // =========================
    function getCreds() {
        return {
            handle: GM_getValue("bsky_handle", ""),
            appPass: GM_getValue("bsky_app_password", ""),
        };
    }
    function setCreds(handle, appPass) {
        GM_setValue("bsky_handle", String(handle || "").trim());
        GM_setValue("bsky_app_password", String(appPass || "").trim());
    }

    function getDiagEnabled() {
        return !!GM_getValue(DIAG_KEY, false);
    }
    function setDiagEnabled(v) {
        GM_setValue(DIAG_KEY, !!v);
    }

    function getAutoOpenPost() {
        const v = GM_getValue(AUTO_OPEN_POST_KEY, "1");
        return v !== "0";
    }
    function setAutoOpenPost(v) {
        GM_setValue(AUTO_OPEN_POST_KEY, v ? "1" : "0");
    }

    function getCollapsed() {
        const raw = GM_getValue(COLLAPSED_KEY, "");
        if (raw === "") return true; // default collapsed on first run
        return raw === "1";
    }
    function setCollapsed(v) {
        GM_setValue(COLLAPSED_KEY, v ? "1" : "0");
    }

    // =========================
    // DIAGNOSTICS
    // =========================
    const DIAG_BOX_ID = "mb_diag_box_v29";

    function ensureDiagBox() {
        let box = document.getElementById(DIAG_BOX_ID);
        if (box) return box;

        box = mk("div", { id: DIAG_BOX_ID });
        setStyle(box, {
            position: "fixed",
            left: "16px",
            bottom: "16px",
            zIndex: 999999,
            width: "min(820px, 92vw)",
            maxHeight: "46vh",
            overflow: "auto",
            background: "rgba(0,0,0,0.9)",
            color: "#fff",
            borderRadius: "14px",
            border: "2px solid rgba(255,255,255,0.25)",
            boxShadow: "0 12px 40px rgba(0,0,0,0.35)",
            padding: "10px 12px",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            fontSize: "12px",
            lineHeight: "1.35",
            display: "none",
            whiteSpace: "pre-wrap",
        });

        const header = mk("div");
        setStyle(header, {
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "8px",
            gap: "10px",
            fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial",
            fontSize: "12px",
            fontWeight: "900",
        });

        const title = mk("div", { text: "Diagnostics (share flow)" });
        const close = mk("button", { type: "button", text: "Close" });
        setStyle(close, {
            border: "2px solid rgba(255,255,255,0.6)",
            background: "transparent",
            color: "#fff",
            borderRadius: "10px",
            padding: "6px 10px",
            cursor: "pointer",
            fontWeight: "900",
        });
        close.addEventListener("click", () => { box.style.display = "none"; });

        const body = mk("div", { id: `${DIAG_BOX_ID}_body`, text: "" });

        append(header, title, close);
        append(box, header, body);
        document.body.appendChild(box);
        return box;
    }

    function diagSetText(text) {
        const box = ensureDiagBox();
        const body = document.getElementById(`${DIAG_BOX_ID}_body`);
        if (body) body.textContent = text || "";
        box.style.display = "block";
    }

    function collectClickables(root) {
        if (!root) return [];
        const nodes = Array.from(root.querySelectorAll("button, [role='button'], a"));
        return nodes.map((n) => ({
            tag: n.tagName.toLowerCase(),
            role: n.getAttribute("role") || "",
            aria: n.getAttribute("aria-label") || "",
            text: (n.innerText || "").trim().replace(/\s+/g, " ").slice(0, 160),
        }));
    }

    function showDiag(prefix, root, foundLink, extra = "") {
        if (!getDiagEnabled()) return;
        const clickables = collectClickables(root);
        const rootDesc = root
        ? `<${root.tagName.toLowerCase()}> role="${root.getAttribute("role") || ""}" text~="${(root.innerText || "").trim().slice(0, 110).replace(/\s+/g, " ")}…"`
      : "(no dialog root found)";

      const out =
            `${prefix}\n` +
            (extra ? `Note: ${extra}\n` : "") +
            `Dialog root: ${rootDesc}\n` +
            `Found link: ${foundLink || "(none)"}\n` +
            `Clickables in dialog (${clickables.length}):\n` +
            clickables.slice(0, 80).map((r, i) =>
                                        `${String(i + 1).padStart(2, " ")}. <${r.tag}> role="${r.role}" aria="${r.aria}" text="${r.text}"`
      ).join("\n") +
          (clickables.length > 80 ? `\n…(${clickables.length - 80} more)` : "");

      console.log("[BirdDiag] root:", root);
      console.log("[BirdDiag] clickables:", clickables);
      console.log("[BirdDiag] foundLink:", foundLink);
      if (extra) console.log("[BirdDiag] extra:", extra);
      diagSetText(out);
  }

    // =========================
    // BLUESKY API
    // =========================
    async function bskyCreateSession(handle, appPass) {
        const res = await fetch(`${BSKY_PDS}/xrpc/com.atproto.server.createSession`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identifier: handle, password: appPass }),
        });
        if (!res.ok) throw new Error(`Bluesky auth failed: ${res.status} ${await res.text()}`);
        return res.json();
    }

    async function bskyUploadBlob(accessJwt, bytes, mimeType) {
        const res = await fetch(`${BSKY_PDS}/xrpc/com.atproto.repo.uploadBlob`, {
            method: "POST",
            headers: { Authorization: `Bearer ${accessJwt}`, "Content-Type": mimeType },
            body: bytes,
        });
        if (!res.ok) throw new Error(`Blob upload failed: ${res.status} ${await res.text()}`);
        return (await res.json()).blob;
    }

    function postUrlFromCreateRecord(handle, uri) {
        const rkey = String(uri || "").split("/").pop();
        if (!rkey) return null;
        const h = String(handle || "").trim();
        if (!h) return null;
        return `https://bsky.app/profile/${encodeURIComponent(h)}/post/${encodeURIComponent(rkey)}`;
    }

    async function bskyCreatePost({ accessJwt, did, handle, blob, alt, shareLink, width, height }) {
        const arW = Number(width);
        const arH = Number(height);
        if (!Number.isFinite(arW) || !Number.isFinite(arH) || arW <= 0 || arH <= 0) {
            throw new Error("Could not determine image width/height for aspectRatio.");
        }
        if (!looksLikeShareLink(shareLink)) throw new Error("Share link missing/invalid.");

        const record = {
            $type: "app.bsky.feed.post",
            text: POST_TEXT,
            facets: buildSingleLinkFacet(POST_TEXT, shareLink),
            createdAt: new Date().toISOString(),
            embed: {
                $type: "app.bsky.embed.images",
                images: [{
                    alt: alt || "",
                    image: blob,
                    aspectRatio: { width: arW, height: arH },
                }],
            },
        };

        const res = await fetch(`${BSKY_PDS}/xrpc/com.atproto.repo.createRecord`, {
            method: "POST",
            headers: { Authorization: `Bearer ${accessJwt}`, "Content-Type": "application/json" },
            body: JSON.stringify({ repo: did, collection: "app.bsky.feed.post", record }),
        });
        if (!res.ok) throw new Error(`Create post failed: ${res.status} ${await res.text()}`);
        return res.json();
    }

    // =========================
    // GOOGLE PHOTOS: current image + bytes
    // =========================
    function findLikelyMainImageElement() {
        // Google Photos single-photo view often has multiple large <img> elements
        // (current + preloaded next/prev, sometimes opacity-swapped).
        // We pick the image that is (a) large, (b) actually visible in the viewport,
        // and (c) top-most at its own center via hit-testing.
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const vCenterX = vw / 2;
        const vCenterY = vh / 2;

        const imgs = Array.from(document.querySelectorAll("img"))
            .filter((img) => img && (img.currentSrc || img.src))
            .filter((img) => (img.naturalWidth || 0) >= 600 && (img.naturalHeight || 0) >= 400);

        const candidates = [];

        for (const img of imgs) {
            const rect = img.getBoundingClientRect();
            if (!rect || rect.width < 200 || rect.height < 200) continue;

            // Must overlap viewport meaningfully
            const ix1 = Math.max(0, rect.left);
            const iy1 = Math.max(0, rect.top);
            const ix2 = Math.min(vw, rect.right);
            const iy2 = Math.min(vh, rect.bottom);
            const iW = ix2 - ix1;
            const iH = iy2 - iy1;
            const iArea = iW > 0 && iH > 0 ? iW * iH : 0;
            if (iArea < 200 * 200) continue;

            // Must not be effectively hidden
            const cs = window.getComputedStyle(img);
            if (!cs) continue;
            if (cs.display === "none" || cs.visibility === "hidden") continue;
            if (parseFloat(cs.opacity || "1") < 0.15) continue;

            // Hit-test at the center of the image's visible rect.
            const cx = clamp(rect.left + rect.width / 2, 0, vw - 1);
            const cy = clamp(rect.top + rect.height / 2, 0, vh - 1);
            let topEl = null;
            try { topEl = document.elementFromPoint(cx, cy); } catch {}
            const hit = topEl === img || (topEl && img.contains(topEl));

            const dx = (rect.left + rect.width / 2) - vCenterX;
            const dy = (rect.top + rect.height / 2) - vCenterY;
            const dist2 = dx * dx + dy * dy;

            // Score: prefer large visible area, centered, and hit-tested.
            // Bonus for hit-tested so we avoid preloaded/hidden layers.
            const score = (iArea * 1.0) - (dist2 * 0.6) + (hit ? 5e8 : 0);

            candidates.push({ img, score, hit, iArea, dist2 });
        }

        if (!candidates.length) return null;

        candidates.sort((a, b) => b.score - a.score);

        // If we have any hit-tested candidates, prefer those even if slightly smaller.
        const hitCandidates = candidates.filter((c) => c.hit);
        if (hitCandidates.length) {
            hitCandidates.sort((a, b) => b.score - a.score);
            return hitCandidates[0].img;
        }
        return candidates[0].img;
    }

    async function fetchImageAsBytes(imgEl) {
        const src = imgEl.currentSrc || imgEl.src;
        if (!src) throw new Error("Could not find image src.");

        try {
            const res = await fetch(src, { credentials: "include" });
            if (!res.ok) throw new Error(`Image fetch failed: ${res.status}`);
            const blob = await res.blob();
            return { bytes: await blob.arrayBuffer(), mimeType: blob.type || "image/jpeg" };
        } catch {
            const w = imgEl.naturalWidth || imgEl.width;
            const h = imgEl.naturalHeight || imgEl.height;
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(imgEl, 0, 0, w, h);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
            const bytes = await (await fetch(dataUrl)).arrayBuffer();
            return { bytes, mimeType: "image/jpeg" };
        }
    }

    // =========================
    // GOOGLE PHOTOS: share link
    // =========================
    function findShareButton() {
        const aria = document.querySelector('button[aria-label*="Share"], button[aria-label*="share"]');
        if (aria) return aria;

        const candidates = Array.from(document.querySelectorAll("button,[role='button']"));
        return candidates.find((n) => norm(n.getAttribute("aria-label")).includes("share")) ||
            candidates.find((n) => norm(n.innerText) === "share") ||
            null;
    }

    function getDialogRoots() {
        return Array.from(document.querySelectorAll("[role='dialog'], [role='alertdialog']"));
    }

    function pickShareRelatedDialog() {
        const dialogs = getDialogRoots();
        const scored = dialogs.map((d) => {
            const t = norm(d.innerText);
            let score = 0;
            if (t.includes("create link to share")) score += 10;
            if (t.includes("create link")) score += 6;
            if (t.includes("copy link")) score += 6;
            if (t.includes("send in google photos")) score += 2;
            if (t.includes("facebook")) score += 2;
            if (t.includes("x")) score += 1;

            if (t.includes("share photos & videos")) score -= 8;
            if (t.includes("help center")) score -= 8;
            if (t === "help") score -= 8;

            return { d, score };
        }).sort((a, b) => b.score - a.score);

        if (scored.length && scored[0].score >= 4) return scored[0].d;
        return null;
    }

    function findButtonInDialogByText(root, wantTextNorm) {
        if (!root) return null;
        const nodes = Array.from(root.querySelectorAll("button,[role='button']"));
        return nodes.find((n) => norm(n.innerText) === wantTextNorm) || null;
    }

    function extractShareLinkDeep(rootOrDoc) {
        const root = rootOrDoc || document;

        const txt = root === document ? (document.body?.innerText || "") : (root.innerText || "");
        const tMatch = extractFirstShareLinkFromString(txt);
        if (tMatch) return tMatch;

        const inputs = Array.from(root.querySelectorAll("input,textarea"));
        for (const el of inputs) {
            const v = (el.value || "").trim();
            const m = extractFirstShareLinkFromString(v);
            if (m) return m;
        }

        const links = Array.from(root.querySelectorAll("a[href]"));
        for (const a of links) {
            const href = (a.getAttribute("href") || "").trim();
            const m = extractFirstShareLinkFromString(href);
            if (m) return m;
        }

        const elems = Array.from(root.querySelectorAll("*"));
        const LIMIT = 2500;
        for (let i = 0; i < Math.min(LIMIT, elems.length); i++) {
            const el = elems[i];
            if (el.attributes) {
                for (const at of Array.from(el.attributes)) {
                    const m = extractFirstShareLinkFromString(at?.value);
                    if (m) return m;
                }
            }
        }
        return null;
    }

    async function closeDialogs() {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await sleep(120);
    }

    async function readClipboardForShareLink() {
        try {
            const t = await navigator.clipboard.readText();
            const m = extractFirstShareLinkFromString(t);
            return (typeof m === "string" && m.startsWith(SHARE_PREFIX)) ? m : null;
        } catch {
            return null;
        }
    }

    async function getShareLinkGooglePhotos({ setStatus, setWaiting }) {
        const immediate = extractShareLinkDeep(document);
        if (immediate && immediate.startsWith(SHARE_PREFIX)) return immediate;

        const shareBtn = findShareButton();
        if (!shareBtn) throw new Error("Couldn't find the Share button. Open a single photo and try again.");

        setStatus("Opening Share…");
        trustedClick(shareBtn);
        await sleep(550);

        let root = pickShareRelatedDialog();
        let found = extractShareLinkDeep(root) || extractShareLinkDeep(document);
        showDiag("After opening Share:", root, found);

        if (!root) {
            await closeDialogs();
            throw new Error("Opened Share, but couldn't identify the share dialog (a Help dialog may be in front). Close Help and try again.");
        }

        let createBtn = findButtonInDialogByText(root, "create link");
        if (createBtn) {
            setStatus("Creating link (attempt)…");
            trustedClick(createBtn);
            await sleep(450);
        }

        const deadline = Date.now() + 18000;
        let toldWait = false;

        while (Date.now() < deadline) {
            root = pickShareRelatedDialog() || root;

            found = extractShareLinkDeep(root) || extractShareLinkDeep(document);

            // clipboard fallback when Copy link exists
            if (!found && root) {
                const copyBtn = findButtonInDialogByText(root, "copy link") || findButtonInDialogByText(root, "copy");
                if (copyBtn) {
                    trustedClick(copyBtn);
                    await sleep(200);
                    const clip = await readClipboardForShareLink();
                    if (clip) found = clip;
                    showDiag("Tried Copy link + clipboard read:", root, found);
                }
            }

            if (found && found.startsWith(SHARE_PREFIX)) {
                setWaiting(false);
                setStatus("Share link ready ✅");
                await closeDialogs();
                return found;
            }

            const stillCreate = !!(root && findButtonInDialogByText(root, "create link"));
            if (stillCreate && !toldWait) {
                toldWait = true;
                setWaiting(true);
                setStatus("Waiting for Google share link…");
showDiag("Waiting for manual Create link…", root, found, "Create link still present; likely requires trusted user gesture.");
            } else {
                if (!toldWait) setStatus("Looking for share link…");
                showDiag("Polling for share URL…", root, found);
            }

            await sleep(350);
        }

        setWaiting(false);
        await closeDialogs();
        throw new Error(
            "Timed out while waiting for a photos.app.goo.gl URL.\n" +
            "If you clicked Create link and it still didn’t appear, Google may be hiding the URL differently."
        );
    }

    // =========================
    // CONFIRM MODAL
    // =========================


    // =========================
    // SMUGMUG: share link (v1)
    // =========================
    async function getShareLinkSmugMug({ setStatus }) {
        const u = normalizeUrl(window.location.href);
        if (!looksLikeShareLink(u)) {
            throw new Error("This page doesn’t look like a SmugMug URL I can share. Open a photo page on mattball.smugmug.com and try again.");
        }
        setStatus("Using SmugMug page URL as share link ✅");
        return u;
    }

    // =========================
    // Unified share-link router
    // =========================
    async function getShareLinkRobust({ setStatus, setWaiting }) {
        const host = window.location.hostname;
        if (host === "photos.google.com") {
            return await getShareLinkGooglePhotos({ setStatus, setWaiting });
        }
        if (isSmugMugHost(host) || host === "mattball.smugmug.com") {
            return await getShareLinkSmugMug({ setStatus });
        }
        const immediate = normalizeUrl(extractShareLinkDeep(document) || "");
        if (looksLikeShareLink(immediate)) return immediate;
        throw new Error("Unsupported site for share-link extraction.");
    }


    function showConfirmModal({ previewUrl, alt, shareLink, width, height }) {
        return new Promise((resolve, reject) => {
            const overlay = setStyle(mk("div"), {
                position: "fixed",
                inset: "0",
                background: "rgba(0,0,0,0.65)",
                zIndex: 999999,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
            });

            const card = setStyle(mk("div"), {
                width: "min(900px, 96vw)",
                background: UI.panelBg,
                borderRadius: "16px",
                border: `2px solid ${UI.panelBorder}`,
                boxShadow: UI.panelShadow,
                overflow: "hidden",
                fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial",
            });

            const header = setStyle(mk("div"), {
                padding: "14px 16px",
                borderBottom: `2px solid ${UI.panelBorder}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
            });

            const leftHeader = mk("div");
            const title = mk("strong", { text: "Confirm Bluesky post" });
            setStyle(title, { color: UI.titleText, fontSize: "14px" });

            const meta = mk("div", { text: `Text: "${POST_TEXT}" (clickable) • Aspect: ${width}×${height}` });
            setStyle(meta, { color: UI.subtleText, fontSize: "12px", fontWeight: "700", marginTop: "4px" });

            leftHeader.appendChild(title);
            leftHeader.appendChild(meta);

            const cancelBtn = mk("button", { type: "button", text: "Cancel" });
            setStyle(cancelBtn, {
                border: `2px solid ${UI.btnGhostBorder}`,
                background: UI.btnGhostBg,
                color: UI.btnGhostText,
                borderRadius: "10px",
                padding: "8px 12px",
                cursor: "pointer",
                fontWeight: "800",
            });

            append(header, leftHeader, cancelBtn);

            const body = setStyle(mk("div"), {
                display: "grid",
                gridTemplateColumns: "1.2fr 1fr",
                gap: "14px",
                padding: "16px",
            });

            const imgWrap = setStyle(mk("div"), {
                border: `2px solid ${UI.inputBorder}`,
                borderRadius: "12px",
                overflow: "hidden",
                background: "rgba(0,0,0,0.03)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: "260px",
            });

            const img = mk("img");
            img.src = previewUrl || "";
            setStyle(img, { maxWidth: "100%", maxHeight: "520px", display: "block" });
            imgWrap.appendChild(img);

            function labeledBox(labelText, valueText, wordBreak = "normal") {
                const wrap = mk("div");
                const lab = mk("div", { text: labelText });
                setStyle(lab, { fontSize: "12px", fontWeight: "900", color: UI.labelText, marginBottom: "6px" });

                const box = mk("div", { text: valueText || "" });
                setStyle(box, {
                    whiteSpace: "pre-wrap",
                    wordBreak,
                    border: `2px solid ${UI.inputBorder}`,
                    borderRadius: "10px",
                    padding: "10px",
                    background: UI.inputBg,
                    color: UI.inputText,
                    minHeight: "44px",
                    fontSize: "13px",
                    lineHeight: "1.35",
                });

                append(wrap, lab, box);
                return wrap;
            }

            const right = mk("div");
            const altBlock = labeledBox("Alt text (posted on image)", alt || "");
            const spacer = mk("div");
            setStyle(spacer, { height: "10px" });
            const linkBlock = labeledBox(`"Bird" will link to`, shareLink || "", "break-all");

            append(right, altBlock, spacer, linkBlock);
            append(body, imgWrap, right);

            const footer = setStyle(mk("div"), {
                padding: "14px 16px",
                borderTop: `2px solid ${UI.panelBorder}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
            });

            const leftFooter = mk("div");
            setStyle(leftFooter, { display: "flex", alignItems: "center", gap: "10px" });

            const autoOpenLabel = mk("label", { text: "Open new post after posting" });
            setStyle(autoOpenLabel, { fontSize: "12px", fontWeight: "900", color: UI.labelText, display: "flex", alignItems: "center", gap: "8px" });

            const autoOpenChk = mk("input", { type: "checkbox" });
            autoOpenChk.checked = getAutoOpenPost();
            autoOpenChk.addEventListener("change", () => setAutoOpenPost(autoOpenChk.checked));
            autoOpenLabel.insertBefore(autoOpenChk, autoOpenLabel.firstChild);
            leftFooter.appendChild(autoOpenLabel);

            const postBtn = mk("button", { type: "button", text: "Post" });
            setStyle(postBtn, {
                border: `2px solid ${UI.btnBorder}`,
                background: UI.btnBg,
                color: UI.btnText,
                borderRadius: "10px",
                padding: "9px 14px",
                cursor: "pointer",
                fontWeight: "900",
            });

            append(footer, leftFooter, postBtn);
            append(card, header, body, footer);
            overlay.appendChild(card);
            document.body.appendChild(overlay);

            const cleanup = () => overlay.remove();

            cancelBtn.addEventListener("click", () => { cleanup(); reject(new Error("User cancelled.")); });
            overlay.addEventListener("click", (e) => { if (e.target === overlay) { cleanup(); reject(new Error("User cancelled.")); } });
            postBtn.addEventListener("click", () => { cleanup(); resolve(true); });
        });
    }

    // =========================
    // DRAG + SAVE POSITIONS
    // =========================
    function loadJson(key) {
        try {
            const raw = GM_getValue(key, "");
            if (!raw) return null;
            return JSON.parse(raw);
        } catch { return null; }
    }
    function saveJson(key, obj) {
        try { GM_setValue(key, JSON.stringify(obj)); } catch {}
    }

    function makeDraggable(panel, handleEl, clampFn, onDrop) {
        let dragging = false;
        let startX = 0, startY = 0;
        let originX = 0, originY = 0;

        const onPointerDown = (e) => {
            if (e.button != null && e.button !== 0) return;
            dragging = true;
            handleEl.setPointerCapture?.(e.pointerId);

            const rect = panel.getBoundingClientRect();
            originX = rect.left;
            originY = rect.top;
            startX = e.clientX;
            startY = e.clientY;

            handleEl.style.cursor = "grabbing";
            e.preventDefault();
        };

        const onPointerMove = (e) => {
            if (!dragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;

            let x = originX + dx;
            let y = originY + dy;

            if (clampFn) {
                const r = clampFn(x, y, panel);
                x = r.x; y = r.y;
            } else {
                const w = panel.offsetWidth;
                const h = panel.offsetHeight;
                const maxX = window.innerWidth - w - 8;
                const maxY = window.innerHeight - h - 8;
                x = clamp(x, 8, Math.max(8, maxX));
                y = clamp(y, 8, Math.max(8, maxY));
            }

            panel.style.left = `${x}px`;
            panel.style.top = `${y}px`;
            panel.style.right = "";
            panel.style.bottom = "";
        };

        const onPointerUp = () => {
            if (!dragging) return;
            dragging = false;
            handleEl.style.cursor = "grab";
            onDrop?.();
        };

        handleEl.addEventListener("pointerdown", onPointerDown);
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
    }

    // =========================
    // COLLAPSED TAB: EDGE SNAP + PEEK
    // =========================
    function setTabForEdge(tab, edge) {
        const isVertical = edge === "left" || edge === "right";
        const size = isVertical ? TAB_SIZE.v : TAB_SIZE.h;

        setStyle(tab, {
            width: `${size.w}px`,
            height: `${size.h}px`,
            borderRadius: "12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "36px",
            lineHeight: "1",
            userSelect: "none",
            cursor: "grab",
            background: UI.panelBg,
            border: `2px solid ${UI.panelBorder}`,
            boxShadow: UI.panelShadow,
        });

        // Slightly bias the emoji inward so it looks centered in the visible portion
        /*const pad = 6;
    tab.style.paddingLeft = isVertical && edge === "left" ? `${TAB_PEEK / 2 + pad}px` : `${pad}px`;
    tab.style.paddingRight = isVertical && edge === "right" ? `${TAB_PEEK / 2 + pad}px` : `${pad}px`;
    tab.style.paddingTop = !isVertical && edge === "top" ? `${TAB_PEEK / 2 + pad}px` : `${pad}px`;
    tab.style.paddingBottom = !isVertical && edge === "bottom" ? `${TAB_PEEK / 2 + pad}px` : `${pad}px`;
    */
        tab.style.padding = "0";
    }

    function snapTabToNearestEdge(tab) {
        const rect = tab.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;

        const distLeft = cx;
        const distRight = window.innerWidth - cx;
        const distTop = cy;
        const distBottom = window.innerHeight - cy;

        const min = Math.min(distLeft, distRight, distTop, distBottom);

        let edge = "left";
        if (min === distRight) edge = "right";
        else if (min === distTop) edge = "top";
        else if (min === distBottom) edge = "bottom";

        setTabForEdge(tab, edge);

        // after edge orientation change, recompute sizes
        const w = tab.offsetWidth;
        const h = tab.offsetHeight;

        const margin = 8;

        // "peek" positions:
        let x = rect.left;
        let y = rect.top;

        if (edge === "left") x = -TAB_PEEK;
        if (edge === "right") x = window.innerWidth - w + TAB_PEEK;
        if (edge === "top") y = -TAB_PEEK;
        if (edge === "bottom") y = window.innerHeight - h + TAB_PEEK;

        // clamp along the non-snapped axis (keep fully inside bounds there)
        const minX = -TAB_PEEK;
        const maxX = window.innerWidth - w + TAB_PEEK;
        const minY = -TAB_PEEK;
        const maxY = window.innerHeight - h + TAB_PEEK;

        x = clamp(x, minX, maxX);
        y = clamp(y, minY, maxY);

        // along the free axis, clamp to margin
        if (edge === "left" || edge === "right") {
            y = clamp(y, margin, Math.max(margin, window.innerHeight - h - margin));
        } else {
            x = clamp(x, margin, Math.max(margin, window.innerWidth - w - margin));
        }

        tab.style.left = `${x}px`;
        tab.style.top = `${y}px`;
        tab.style.right = "";
        tab.style.bottom = "";

        return { x, y, edge };
    }

    function tabDragClamp(x, y, tab) {
        const w = tab.offsetWidth;
        const h = tab.offsetHeight;

        const minX = -TAB_PEEK;
        const maxX = window.innerWidth - w + TAB_PEEK;
        const minY = -TAB_PEEK;
        const maxY = window.innerHeight - h + TAB_PEEK;

        return { x: clamp(x, minX, maxX), y: clamp(y, minY, maxY) };
    }

    // =========================
    // UI: PANEL + COLLAPSED TAB
    // =========================
    const PANEL_ID = "mb-bsky-panel-v29";
    const TAB_ID = "mb-bsky-tab-v29";

    let panelEl = null;
    let tabEl = null;

    function syncCollapsedState() {
        const collapsed = getCollapsed();
        if (panelEl) panelEl.style.display = collapsed ? "none" : "block";
        if (tabEl) tabEl.style.display = collapsed ? "flex" : "none";

        if (collapsed && tabEl) {
            const saved = loadJson(TAB_POS_KEY) || { x: -TAB_PEEK, y: 160, edge: "left" };
            const edge = saved.edge || "left";
            setTabForEdge(tabEl, edge);

            // Restore last position exactly
            tabEl.style.left = `${saved.x}px`;
            tabEl.style.top = `${saved.y}px`;
            tabEl.style.right = "";
            tabEl.style.bottom = "";

            // Safety clamp only if it drifted off-screen
            const clamped = tabDragClamp(saved.x, saved.y, tabEl);
            tabEl.style.left = `${clamped.x}px`;
            tabEl.style.top = `${clamped.y}px`;
            saveJson(TAB_POS_KEY, { ...saved, ...clamped, edge });
        }

        if (!collapsed && panelEl) {
            // If the panel was saved off-screen (window resize / monitor change),
            // clamp it back into view and persist the corrected position.
            const rect = panelEl.getBoundingClientRect();
            const pad = 8;
            const maxX = Math.max(pad, window.innerWidth - rect.width - pad);
            const maxY = Math.max(pad, window.innerHeight - rect.height - pad);

            const curLeft = Number.isFinite(parseFloat(panelEl.style.left)) ? parseFloat(panelEl.style.left) : rect.left;
            const curTop = Number.isFinite(parseFloat(panelEl.style.top)) ? parseFloat(panelEl.style.top) : rect.top;

            const x = clamp(curLeft, pad, maxX);
            const y = clamp(curTop, pad, maxY);

            panelEl.style.left = `${x}px`;
            panelEl.style.top = `${y}px`;
            saveJson(POS_KEY, { x, y });
        }
    }

    function buildUI() {
        if (document.getElementById(PANEL_ID) || document.getElementById(TAB_ID)) return;

        // ---------- Collapsed Tab ----------
        tabEl = mk("div", { id: TAB_ID, text: "🦋" });
        setStyle(tabEl, {
            position: "fixed",
            zIndex: 999999,
            userSelect: "none",
            cursor: "grab",
        });

        const savedTab = loadJson(TAB_POS_KEY) || { x: -TAB_PEEK, y: 160, edge: "left" };
        setTabForEdge(tabEl, savedTab.edge || "left");
        tabEl.style.left = `${savedTab.x ?? -TAB_PEEK}px`;
        tabEl.style.top = `${savedTab.y ?? 160}px`;

        // Drag + snap + peek
        makeDraggable(
            tabEl,
            tabEl,
            (x, y, el) => tabDragClamp(x, y, el),
            () => {
                const pos = snapTabToNearestEdge(tabEl);
                saveJson(TAB_POS_KEY, pos);
            }
        );

        // Click to expand (ignore drag)
        let tabDownAt = null;
        tabEl.addEventListener("pointerdown", (e) => {
            tabDownAt = { x: e.clientX, y: e.clientY, t: Date.now() };
        });
        tabEl.addEventListener("click", (e) => {
            if (tabDownAt) {
                const dx = Math.abs((tabDownAt.x || 0) - e.clientX);
                const dy = Math.abs((tabDownAt.y || 0) - e.clientY);
                if (dx > 6 || dy > 6) return;
            }
            setCollapsed(false);
            syncCollapsedState();
        });

        document.body.appendChild(tabEl);

        // ---------- Expanded Panel ----------
        panelEl = mk("div", { id: PANEL_ID });
        setStyle(panelEl, {
            position: "fixed",
            zIndex: 999999,
            width: "390px",
            background: UI.panelBg,
            border: `2px solid ${UI.panelBorder}`,
            borderRadius: "16px",
            boxShadow: UI.panelShadow,
            padding: "12px",
            fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial",
        });

        const savedPanel = loadJson(POS_KEY);
        panelEl.style.left = `${savedPanel?.x ?? 16}px`;
        panelEl.style.top = `${savedPanel?.y ?? 16}px`;

        const styleTag = mk("style", { text: "" });
        styleTag.textContent = `
      #${PANEL_ID} textarea::placeholder, #${PANEL_ID} input::placeholder { color: ${UI.placeholderText} !important; opacity: 1 !important; }
      #${PANEL_ID} textarea:focus, #${PANEL_ID} input:focus { outline: none !important; box-shadow: 0 0 0 2px rgba(0,0,0,0.25) !important; }
      #${PANEL_ID} button:disabled { cursor: not-allowed !important; }
    `;
      panelEl.appendChild(styleTag);

      const titleRow = mk("div");
      setStyle(titleRow, {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          marginBottom: "10px",
      });

      const dragHandle = mk("div");
      setStyle(dragHandle, {
          display: "flex",
          alignItems: "baseline",
          gap: "8px",
          flexWrap: "wrap",
          cursor: "grab",
          userSelect: "none",
          padding: "6px 8px",
          borderRadius: "12px",
          background: "rgba(0,0,0,0.03)",
          border: `1px solid ${UI.panelBorder}`,
          flex: "1 1 auto",
      });

      const tStrong = mk("strong", { text: "Bluesky Poster" });
      setStyle(tStrong, { color: UI.titleText, fontSize: "14px" });

      const tSpan = mk("span", { text: "(Bird is link)" });
      setStyle(tSpan, { color: UI.subtleText, fontSize: "12px", fontWeight: "900" });

      append(dragHandle, tStrong, tSpan);

      const rightBtns = mk("div");
      setStyle(rightBtns, { display: "flex", gap: "8px", alignItems: "center" });

      const collapseBtn = mk("button", { type: "button", text: "🦋", title: "Collapse" });
      setStyle(collapseBtn, {
          border: `2px solid ${UI.btnGhostBorder}`,
          background: UI.btnGhostBg,
          color: UI.btnGhostText,
          borderRadius: "12px",
          padding: "6px 10px",
          cursor: "pointer",
          fontSize: "13px",
          fontWeight: "900",
          lineHeight: "1",
      });

      const diagBtn = mk("button", { type: "button", text: "🧪", title: "Toggle Diagnostics" });
      setStyle(diagBtn, {
          border: `2px solid ${UI.btnGhostBorder}`,
          background: getDiagEnabled() ? UI.btnBg : UI.btnGhostBg,
          color: getDiagEnabled() ? UI.btnText : UI.btnGhostText,
          borderRadius: "12px",
          padding: "6px 10px",
          cursor: "pointer",
          fontSize: "13px",
          fontWeight: "900",
          lineHeight: "1",
      });

      const gear = mk("button", { type: "button", text: "⚙︎", title: "Settings (Bluesky credentials)" });
      setStyle(gear, {
          border: `2px solid ${UI.btnGhostBorder}`,
          background: UI.btnGhostBg,
          color: UI.btnGhostText,
          borderRadius: "12px",
          padding: "6px 10px",
          cursor: "pointer",
          fontSize: "13px",
          fontWeight: "900",
          lineHeight: "1",
      });

      append(rightBtns, collapseBtn, diagBtn, gear);
      append(titleRow, dragHandle, rightBtns);
      panelEl.appendChild(titleRow);

      makeDraggable(panelEl, dragHandle, null, () => {
          const rect = panelEl.getBoundingClientRect();
          saveJson(POS_KEY, { x: rect.left, y: rect.top });
      });

      // Settings drawer
      const settings = mk("div");
      setStyle(settings, {
          display: "none",
          border: `2px solid ${UI.inputBorder}`,
          borderRadius: "12px",
          padding: "10px",
          marginBottom: "10px",
          background: "rgba(0,0,0,0.02)",
      });

      const sTitle = mk("div", { text: "Settings" });
      setStyle(sTitle, { fontSize: "12px", fontWeight: "900", color: UI.labelText, marginBottom: "8px" });

      const handleLabel = mk("div", { text: "Bluesky handle" });
      setStyle(handleLabel, { fontSize: "12px", fontWeight: "800", color: UI.labelText, marginBottom: "6px" });

      const handleInput = mk("input", { type: "text", placeholder: "you.bsky.social" });
      setStyle(handleInput, {
          width: "100%",
          boxSizing: "border-box",
          borderRadius: "10px",
          border: `2px solid ${UI.inputBorder}`,
          padding: "8px 10px",
          fontSize: "13px",
          background: UI.inputBg,
          color: UI.inputText,
      });

      const passLabel = mk("div", { text: "App password" });
      setStyle(passLabel, { fontSize: "12px", fontWeight: "800", color: UI.labelText, marginTop: "10px", marginBottom: "6px" });

      const passInput = mk("input", { type: "password", placeholder: "xxxx-xxxx-xxxx-xxxx" });
      setStyle(passInput, {
          width: "100%",
          boxSizing: "border-box",
          borderRadius: "10px",
          border: `2px solid ${UI.inputBorder}`,
          padding: "8px 10px",
          fontSize: "13px",
          background: UI.inputBg,
          color: UI.inputText,
      });

      const sBtns = mk("div");
      setStyle(sBtns, { display: "flex", gap: "10px", marginTop: "10px" });

      const saveBtn = mk("button", { type: "button", text: "Save" });
      setStyle(saveBtn, {
          border: `2px solid ${UI.btnBorder}`,
          background: UI.btnBg,
          color: UI.btnText,
          borderRadius: "12px",
          padding: "8px 12px",
          cursor: "pointer",
          fontSize: "13px",
          fontWeight: "900",
      });

      const closeBtn = mk("button", { type: "button", text: "Close" });
      setStyle(closeBtn, {
          border: `2px solid ${UI.btnGhostBorder}`,
          background: UI.btnGhostBg,
          color: UI.btnGhostText,
          borderRadius: "12px",
          padding: "8px 12px",
          cursor: "pointer",
          fontSize: "13px",
          fontWeight: "900",
      });

      append(sBtns, saveBtn, closeBtn);
      append(settings, sTitle, handleLabel, handleInput, passLabel, passInput, sBtns);
      panelEl.appendChild(settings);

      const altLabel = mk("div", { text: "Alt text" });
      setStyle(altLabel, { fontSize: "12px", fontWeight: "900", color: UI.labelText, marginBottom: "6px" });

      const altBox = mk("textarea", { placeholder: "Write alt text here (optional)..." });
      setStyle(altBox, {
          width: "100%",
          boxSizing: "border-box",
          minHeight: "90px",
          resize: "vertical",
          borderRadius: "12px",
          border: `2px solid ${UI.inputBorder}`,
          padding: "10px",
          fontSize: "14px",
          lineHeight: "1.4",
          background: UI.inputBg,
          color: UI.inputText,
      });

      const status = mk("div", { text: "Ready." });
      setStyle(status, {
          marginTop: "10px",
          fontSize: "12px",
          fontWeight: "900",
          color: UI.subtleText,
          border: `1px solid ${UI.panelBorder}`,
          borderRadius: "12px",
          padding: "8px 10px",
          background: "rgba(0,0,0,0.02)",
          whiteSpace: "pre-wrap",
      });

      const waitHint = mk("div", { text: "" });
      setStyle(waitHint, {
          marginTop: "8px",
          fontSize: "12px",
          fontWeight: "900",
          color: "#0a3c8c",
          border: "2px solid #0a3c8c",
          borderRadius: "12px",
          padding: "8px 10px",
          background: "rgba(10,60,140,0.08)",
          display: "none",
          whiteSpace: "pre-wrap",
      });

      const postBtn = mk("button", { type: "button", text: "Post to Bluesky" });
      setStyle(postBtn, {
          width: "100%",
          marginTop: "10px",
          border: `2px solid ${UI.btnBorder}`,
          background: UI.btnBg,
          color: UI.btnText,
          borderRadius: "12px",
          padding: "12px 12px",
          cursor: "pointer",
          fontSize: "14px",
          fontWeight: "900",
      });

      append(panelEl, altLabel, altBox, status, waitHint, postBtn);
      document.body.appendChild(panelEl);

      const setStatus = (t) => { status.textContent = t; };
      const setWaiting = (on) => {
          const isGoogle = window.location.hostname === "photos.google.com";
          waitHint.style.display = (on && isGoogle) ? "block" : "none";
          waitHint.textContent = (on && isGoogle)
              ? "Step 1 (Google): Click “Create link” in the share dialog ONCE.\nThen wait — I’ll continue automatically."
              : "";
      };

      function loadSettingsFields() {
          const c = getCreds();
          handleInput.value = c.handle || "";
          passInput.value = c.appPass || "";
      }
      function openSettings() {
          loadSettingsFields();
          settings.style.display = "block";
          setStatus("Settings open. Add handle + app password, then Save.");
      }
      function closeSettings() {
          settings.style.display = "none";
          setStatus("Ready.");
      }

      gear.addEventListener("click", (e) => {
          e.preventDefault(); e.stopPropagation();
          settings.style.display === "none" ? openSettings() : closeSettings();
      });

      saveBtn.addEventListener("click", (e) => {
          e.preventDefault(); e.stopPropagation();
          setCreds(handleInput.value, passInput.value);
          toast("Saved credentials.", "ok");
          closeSettings();
      });

      closeBtn.addEventListener("click", (e) => {
          e.preventDefault(); e.stopPropagation();
          closeSettings();
      });

      diagBtn.addEventListener("click", (e) => {
          e.preventDefault(); e.stopPropagation();
          const now = !getDiagEnabled();
          setDiagEnabled(now);
          diagBtn.style.background = now ? UI.btnBg : UI.btnGhostBg;
          diagBtn.style.color = now ? UI.btnText : UI.btnGhostText;
          toast(`Diagnostics ${now ? "ON" : "OFF"}.`, now ? "ok" : "info");
          if (now) ensureDiagBox();
      });

      collapseBtn.addEventListener("click", (e) => {
          e.preventDefault(); e.stopPropagation();
          setCollapsed(true);
          // DO NOT snap here — just reveal the tab at its last saved position
          syncCollapsedState();
      });

      async function runPost() {
          const { handle, appPass } = getCreds();
          if (!handle || !appPass) {
              openSettings();
              throw new Error("Add Bluesky handle + app password first (⚙︎).");
          }

          const imgEl = findLikelyMainImageElement();
          if (!imgEl) throw new Error("Couldn't find the main photo. Open a single photo and try again.");

          const w = imgEl.naturalWidth || imgEl.width;
          const h = imgEl.naturalHeight || imgEl.height;
          if (!w || !h) throw new Error("Could not determine image dimensions (width/height).");

          const shareLink = await getShareLinkRobust({ setStatus, setWaiting });

          setStatus("Fetching image bytes…");
          const { bytes, mimeType } = await fetchImageAsBytes(imgEl);

          const alt = (altBox.value || "").trim();
          await showConfirmModal({
              previewUrl: imgEl.currentSrc || imgEl.src || "",
              alt,
              shareLink,
              width: w,
              height: h,
          });

          setStatus("Signing into Bluesky…");
          const session = await bskyCreateSession(handle, appPass);

          setStatus("Uploading image…");
          const blob = await bskyUploadBlob(session.accessJwt, bytes, mimeType);

          setStatus('Posting… ("Bird" is clickable)');
          const result = await bskyCreatePost({
              accessJwt: session.accessJwt,
              did: session.did,
              handle: session.handle || handle,
              blob,
              alt,
              shareLink,
              width: w,
              height: h,
          });

          setStatus("Posted ✅");
          toast("Posted ✅", "ok");

          if (getAutoOpenPost()) {
              const url = postUrlFromCreateRecord(session.handle || handle, result?.uri);
              if (url) {
                  try { window.open(url, "_blank", "noopener,noreferrer"); } catch {}
              }
          }
      }

      async function withButtonLock(btn, busyText, fn) {
          const oldText = btn.textContent;
          btn.disabled = true;
          btn.style.opacity = "0.7";
          btn.textContent = busyText;
          try { await fn(); }
          finally {
              btn.disabled = false;
              btn.style.opacity = "1";
              btn.textContent = oldText;
          }
      }

      postBtn.addEventListener("click", () => {
          withButtonLock(postBtn, "Working…", async () => {
              try {
                  await runPost();
              } catch (e) {
                  toast(e.message, "error");
                  setWaiting(false);
                  setStatus(`Error: ${e.message}`);
              }
          }).catch(() => {});
      });

      // Start collapsed by default on first run
      if (GM_getValue(COLLAPSED_KEY, "") === "") setCollapsed(true);

      syncCollapsedState();
  }

    // =========================
    // SPA keepalive
    // =========================
    const obs = new MutationObserver(() => buildUI());
    obs.observe(document.documentElement, { childList: true, subtree: true });
    buildUI();

    // Emergency reset: Ctrl+Shift+0 brings the widget back on-screen and collapses it.
    window.addEventListener("keydown", (e) => {
        if (e.ctrlKey && e.shiftKey && (e.key === "0" || e.code === "Digit0")) {
            e.preventDefault();
            saveJson(POS_KEY, { x: 16, y: 16 });
            saveJson(TAB_POS_KEY, { x: -TAB_PEEK, y: 160, edge: "left" });
            setCollapsed(true);
            syncCollapsedState();
            toast("Reset widget position.", "ok");
        }
    });

    window.addEventListener("resize", () => {
        if (tabEl && getCollapsed()) {
            const pos = snapTabToNearestEdge(tabEl);
            saveJson(TAB_POS_KEY, pos);
        }
        if (panelEl && !getCollapsed()) {
            const rect = panelEl.getBoundingClientRect();
            const maxX = window.innerWidth - rect.width - 8;
            const maxY = window.innerHeight - rect.height - 8;
            const x = clamp(rect.left, 8, Math.max(8, maxX));
            const y = clamp(rect.top, 8, Math.max(8, maxY));
            panelEl.style.left = `${x}px`;
            panelEl.style.top = `${y}px`;
            saveJson(POS_KEY, { x, y });
        }
    });
})();