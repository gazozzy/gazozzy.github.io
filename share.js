(() => {
  "use strict";

  const HASH_PREFIX = "#s=";
  const SCHEMA_VERSION = 2;
  const MAX_HASH_LEN = 4096;
  const MAX_JSON_BYTES = 16384;
  const MAX_TEXT_LEN = 80;

  function init() {
    const hero = document.querySelector(".hero-result");
    const grid = document.querySelector(".grid");
    if (!hero || !grid) return;

    injectStyles();

    const toolId = getToolId();
    const ui = mountActionBar(hero);
    const defaultState = captureState(toolId);

    let cachedHash = "";
    let dirty = true;
    let cacheSeq = 0;
    let loadSeq = 0;
    let debounceTimer = null;

    async function refreshCache(seq) {
      try {
        const encoded = await encodeState(captureState(toolId));
        if (seq === cacheSeq) {
          cachedHash = encoded;
          dirty = false;
        }
      } catch (_) {
        if (seq === cacheSeq) dirty = true;
      }
    }

    function markDirty() {
      ++loadSeq;
      const seq = ++cacheSeq;
      dirty = true;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => refreshCache(seq), 60);
    }

    grid.addEventListener("input", markDirty);
    grid.addEventListener("change", markDirty);
    const tabWrap = document.querySelector(".tabs");
    if (tabWrap) tabWrap.addEventListener("click", markDirty);

    // Share button handler (preserves user gesture on iOS Safari & Android Chrome)
    ui.shareBtn.addEventListener("click", () => {
      const baseUrl = window.location.origin + window.location.pathname + window.location.search;

      if (!dirty && cachedHash) {
        const shareUrl = baseUrl + HASH_PREFIX + cachedHash;
        let urlUpdated = false;
        try {
          window.history.replaceState(null, "", HASH_PREFIX + cachedHash);
          urlUpdated = true;
        } catch (_) {}
        copyToClipboard(shareUrl).then(copied => {
          showFeedback(ui.shareBtn, copied ? "copied" : (urlUpdated ? "url-only" : "error"));
        });
        return;
      }

      const seq = ++cacheSeq;
      clearTimeout(debounceTimer);
      let urlUpdated = false;

      const urlPromise = encodeState(captureState(toolId)).then(encoded => {
        if (seq === cacheSeq) {
          cachedHash = encoded;
          dirty = false;
        }
        try {
          window.history.replaceState(null, "", HASH_PREFIX + encoded);
          urlUpdated = true;
        } catch (_) {}
        return baseUrl + HASH_PREFIX + encoded;
      });

      copyAsyncUrl(urlPromise)
        .then(copied => {
          showFeedback(ui.shareBtn, copied ? "copied" : (urlUpdated ? "url-only" : "error"));
        })
        .catch(err => {
          const status = err && err.code === "TOO_LARGE" ? "too-large" : "error";
          showFeedback(ui.shareBtn, status);
        });
    });

    // Reset button handler
    ui.resetBtn.addEventListener("click", () => {
      ++loadSeq;
      applyState(defaultState, toolId);
      ui.badge.classList.add("fm-hidden");
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch (_) {}
      document.dispatchEvent(new CustomEvent("fm:state-applied", { detail: { source: "reset" } }));
      markDirty();
    });

    async function loadFromHash() {
      const seq = ++loadSeq;
      const hash = window.location.hash || "";
      if (!hash.startsWith(HASH_PREFIX)) return;
      const payload = hash.slice(HASH_PREFIX.length).trim();
      if (!payload || payload.length > MAX_HASH_LEN) return;

      try {
        const decoded = await decodeState(payload);
        if (seq !== loadSeq || window.location.hash !== hash) return;
        if (applyState(decoded, toolId)) {
          ui.badge.classList.remove("fm-hidden");
          document.dispatchEvent(new CustomEvent("fm:state-applied", { detail: { source: "hash" } }));
          markDirty();
        }
      } catch (_) {
        // Ignore malformed, truncated, or mismatched-tool hashes gracefully
      }
    }

    window.addEventListener("hashchange", loadFromHash);

    if (window.location.hash.startsWith(HASH_PREFIX)) {
      loadFromHash();
    } else {
      refreshCache(++cacheSeq);
    }
  }

  // --- Tool Identification & Stable Field Mapping ---

  function getToolId() {
    const clean = (window.location.pathname || "/")
      .replace(/\/index\.html$/i, "")
      .replace(/^\/+|\/+$/g, "");
    return clean || "root";
  }

  function getControlsWithKeys() {
    const controls = Array.from(document.querySelectorAll(".grid input, .grid select, .grid textarea"));
    const classCounts = Object.create(null);
    const usedKeys = new Set();

    return controls.map((el, idx) => {
      let key = "";
      if (el.dataset && el.dataset.shareKey) {
        key = "k:" + el.dataset.shareKey.trim();
      } else if (el.id) {
        key = el.id;
      } else if (el.type === "radio" && el.name) {
        key = `r:${el.name}:${el.value}`;
      } else if (el.name) {
        key = "n:" + el.name;
      } else {
        const cls = Array.from(el.classList).find(c => !c.startsWith("fm-")) || "field";
        const count = classCounts[cls] || 0;
        classCounts[cls] = count + 1;
        key = `c:${cls}:${count}`;
      }

      if (usedKeys.has(key)) key = `${key}#${idx}`;
      usedKeys.add(key);
      return { el, key };
    });
  }

  function getTabs() {
    return Array.from(document.querySelectorAll(".tabs .tab-btn"));
  }

  function captureState(toolId) {
    const entries = getControlsWithKeys();
    const fields = Object.create(null);

    for (const { el, key } of entries) {
      if (el.type === "checkbox" || el.type === "radio") {
        fields[key] = el.checked ? 1 : 0;
      } else {
        fields[key] = String(el.value ?? "").slice(0, MAX_TEXT_LEN);
      }
    }

    const state = { v: SCHEMA_VERSION, tool: toolId, f: fields };
    const tabs = getTabs();
    if (tabs.length > 0) {
      const activeIdx = tabs.findIndex(btn => btn.classList.contains("active"));
      if (activeIdx >= 0) state.t = activeIdx;
    }
    return state;
  }

  function sanitizeValue(el, rawVal) {
    if (el.type === "checkbox" || el.type === "radio") {
      if (typeof rawVal === "boolean") return rawVal;
      if (rawVal === 1 || rawVal === 0) return Boolean(rawVal);
      return null;
    }

    if (rawVal === null || rawVal === undefined) return null;
    const str = String(rawVal);

    if (el.tagName === "SELECT") {
      const valid = Array.from(el.options).some(opt => opt.value === str);
      return valid ? str : null;
    }

    if (el.type === "number" || el.type === "range") {
      if (str.trim() === "") return "";
      const num = Number(str);
      if (!Number.isFinite(num)) return null;
      let clamped = num;
      if (el.min !== "" && Number.isFinite(Number(el.min))) {
        clamped = Math.max(Number(el.min), clamped);
      }
      if (el.max !== "" && Number.isFinite(Number(el.max))) {
        clamped = Math.min(Number(el.max), clamped);
      }
      return String(clamped);
    }

    return str.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, MAX_TEXT_LEN);
  }

  function applyState(state, expectedToolId) {
    if (!state || typeof state !== "object") return false;
    if (state.v !== SCHEMA_VERSION) return false;
    if (typeof state.tool !== "string" || state.tool !== expectedToolId) return false;
    if (!state.f || typeof state.f !== "object" || Array.isArray(state.f)) return false;

    // 1. Restore active tab first (e.g. Compound Calculator modes)
    const tabs = getTabs();
    if (Number.isInteger(state.t) && state.t >= 0 && state.t < tabs.length) {
      if (!tabs[state.t].classList.contains("active")) {
        tabs[state.t].click();
      }
    }

    // 2. Restore form controls by stable key with validation
    const entries = getControlsWithKeys();
    let anyChanged = false;
    let matchedCount = 0;

    entries.forEach(({ el, key }) => {
      if (!Object.prototype.hasOwnProperty.call(state.f, key)) return;
      if (el.disabled) return;

      const safeVal = sanitizeValue(el, state.f[key]);
      if (safeVal === null) return;
      matchedCount++;

      if (el.type === "checkbox" || el.type === "radio") {
        if (el.checked !== safeVal) {
          el.checked = safeVal;
          el.dispatchEvent(new Event("change", { bubbles: true }));
          anyChanged = true;
        }
      } else if (el.value !== safeVal) {
        el.value = safeVal;
        const evType = el.tagName === "SELECT" ? "change" : "input";
        el.dispatchEvent(new Event(evType, { bubbles: true }));
        anyChanged = true;
      }
    });

    if (matchedCount === 0) return false;

    if (!anyChanged && entries.length > 0) {
      const first = entries[0].el;
      first.dispatchEvent(new Event(first.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    }

    return true;
  }

  // --- Compact Compression & URL-Safe Base64 Encoding ---

  function toBase64Url(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromBase64Url(str) {
    if (!/^[A-Za-z0-9\-_]+$/.test(str)) throw new Error("Invalid encoding");
    let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async function streamTransform(bytes, stream, maxOutBytes) {
    const writer = stream.writable.getWriter();
    const writePromise = writer.write(bytes).then(() => writer.close());
    const reader = stream.readable.getReader();
    const chunks = [];
    let total = 0;

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > maxOutBytes) {
          await reader.cancel();
          const err = new Error("Payload exceeds size limit");
          err.code = "TOO_LARGE";
          throw err;
        }
        chunks.push(value);
      }
      await writePromise;
    } catch (err) {
      try { await writer.abort(); } catch (_) {}
      throw err;
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    return merged;
  }

  async function encodeState(state) {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(state));
    if (jsonBytes.length > MAX_JSON_BYTES) {
      const err = new Error("State too large");
      err.code = "TOO_LARGE";
      throw err;
    }

    let token = "";

    if (typeof CompressionStream === "function") {
      try {
        const compressed = await streamTransform(
          jsonBytes,
          new CompressionStream("deflate-raw"),
          MAX_JSON_BYTES
        );
        if (compressed.length < jsonBytes.length) {
          token = "z" + toBase64Url(compressed);
        }
      } catch (_) {}
    }

    if (!token) {
      token = "u" + toBase64Url(jsonBytes);
    }

    if (token.length > MAX_HASH_LEN) {
      const err = new Error("Encoded scenario exceeds URL limit");
      err.code = "TOO_LARGE";
      throw err;
    }

    return token;
  }

  async function decodeState(token) {
    if (token.length < 2 || token.length > MAX_HASH_LEN) {
      throw new Error("Invalid token length");
    }

    const mode = token.charAt(0);
    const raw = fromBase64Url(token.slice(1));
    let jsonBytes;

    if (mode === "z" && typeof DecompressionStream === "function") {
      jsonBytes = await streamTransform(
        raw,
        new DecompressionStream("deflate-raw"),
        MAX_JSON_BYTES
      );
    } else if (mode === "u") {
      if (raw.length > MAX_JSON_BYTES) throw new Error("Payload too large");
      jsonBytes = raw;
    } else {
      throw new Error("Unsupported scenario format");
    }

    return JSON.parse(new TextDecoder().decode(jsonBytes));
  }

  // --- Clipboard & UI Helpers ---

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function copyAsyncUrl(urlPromise) {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.write === "function" &&
      typeof ClipboardItem === "function" &&
      window.isSecureContext
    ) {
      try {
        const item = new ClipboardItem({
          "text/plain": urlPromise.then(url => new Blob([url], { type: "text/plain" }))
        });
        await navigator.clipboard.write([item]);
        return true;
      } catch (_) {}
    }
    const url = await urlPromise;
    return copyToClipboard(url);
  }

  function showFeedback(btn, status) {
    if (btn._timer) clearTimeout(btn._timer);
    btn.classList.remove("fm-copied", "fm-error");

    if (status === "copied") {
      btn.classList.add("fm-copied");
      btn.innerHTML = `${CHECK_SVG}<span>Link Copied!</span>`;
    } else if (status === "url-only") {
      btn.innerHTML = `${LINK_SVG}<span>URL Updated in Bar</span>`;
    } else if (status === "too-large") {
      btn.classList.add("fm-error");
      btn.innerHTML = `${LINK_SVG}<span>Scenario Too Large</span>`;
    } else {
      btn.classList.add("fm-error");
      btn.innerHTML = `${LINK_SVG}<span>Unable to Share</span>`;
    }

    btn._timer = setTimeout(() => {
      btn.classList.remove("fm-copied", "fm-error");
      btn.innerHTML = `${LINK_SVG}<span>Share Scenario</span>`;
    }, 2400);
  }

  const LINK_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
  const CHECK_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

  function mountActionBar(hero) {
    const bar = document.createElement("div");
    bar.className = "fm-share-bar";
    bar.innerHTML = `
      <div class="fm-share-actions">
        <button type="button" class="fm-share-btn" aria-label="Copy client-side link to this scenario">
          ${LINK_SVG}<span>Share Scenario</span>
        </button>
        <button type="button" class="fm-reset-btn" title="Reset inputs to default values">Reset</button>
      </div>
      <div class="fm-share-meta">
        <span class="fm-shared-badge fm-hidden">Shared scenario</span>
        <span class="fm-priv-note">Client-side link · Never sent to our servers</span>
      </div>
    `;
    hero.insertAdjacentElement("afterend", bar);

    return {
      bar,
      shareBtn: bar.querySelector(".fm-share-btn"),
      resetBtn: bar.querySelector(".fm-reset-btn"),
      badge: bar.querySelector(".fm-shared-badge")
    };
  }

  function injectStyles() {
    if (document.getElementById("fm-share-styles")) return;
    const style = document.createElement("style");
    style.id = "fm-share-styles";
    style.textContent = `
      .fm-share-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        margin: -6px 0 16px;
        padding: 9px 12px;
        background: rgba(11, 18, 32, 0.72);
        border: 1px solid var(--border, #334155);
        border-radius: 10px;
      }
      .fm-share-actions {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .fm-share-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: rgba(56, 189, 248, 0.12);
        color: var(--accent, #38bdf8);
        border: 1px solid rgba(56, 189, 248, 0.4);
        border-radius: 7px;
        padding: 6px 12px;
        font-size: 0.82rem;
        font-weight: 600;
        font-family: inherit;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .fm-share-btn:hover {
        background: rgba(56, 189, 248, 0.22);
        border-color: var(--accent, #38bdf8);
      }
      .fm-share-btn.fm-copied {
        background: rgba(34, 197, 94, 0.16);
        color: var(--accent-2, #22c55e);
        border-color: rgba(34, 197, 94, 0.55);
      }
      .fm-share-btn.fm-error {
        background: rgba(244, 63, 94, 0.14);
        color: var(--danger, #f43f5e);
        border-color: rgba(244, 63, 94, 0.5);
      }
      .fm-reset-btn {
        background: transparent;
        color: var(--muted, #94a3b8);
        border: 1px solid var(--border, #334155);
        border-radius: 7px;
        padding: 6px 10px;
        font-size: 0.8rem;
        font-weight: 600;
        font-family: inherit;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .fm-reset-btn:hover {
        color: var(--text, #f8fafc);
        border-color: var(--muted, #94a3b8);
      }
      .fm-share-meta {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
      }
      .fm-shared-badge {
        font-size: 0.72rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--accent-2, #22c55e);
        background: rgba(34, 197, 94, 0.12);
        border: 1px solid rgba(34, 197, 94, 0.35);
        padding: 2px 8px;
        border-radius: 999px;
      }
      .fm-priv-note {
        font-size: 0.76rem;
        color: var(--muted, #94a3b8);
      }
      .fm-hidden { display: none !important; }
      @media (max-width: 520px) {
        .fm-priv-note { display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
