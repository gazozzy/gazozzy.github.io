(() => {
  "use strict";

  const HASH_PREFIX = "#s=";
  const XOR_KEY = "FM26#Priv";

  function init() {
    const hero = document.querySelector(".hero-result");
    const grid = document.querySelector(".grid");
    if (!hero || !grid) return;

    injectStyles();

    const ui = mountActionBar(hero);
    const defaultState = captureState();

    let cachedHash = "";
    let dirty = true;
    let debounceTimer = null;

    async function refreshCache() {
      try {
        cachedHash = await encodeState(captureState());
        dirty = false;
      } catch (_) {
        dirty = true;
      }
    }

    function markDirty() {
      dirty = true;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(refreshCache, 120);
    }

    // Track changes across inputs, selects, and tabs
    grid.addEventListener("input", markDirty);
    grid.addEventListener("change", markDirty);
    const tabWrap = document.querySelector(".tabs");
    if (tabWrap) tabWrap.addEventListener("click", markDirty);

    // Share button handler
    ui.shareBtn.addEventListener("click", async () => {
      try {
        const encoded = !dirty && cachedHash
          ? cachedHash
          : await encodeState(captureState());
        cachedHash = encoded;
        dirty = false;

        const baseUrl = window.location.origin + window.location.pathname + window.location.search;
        const shareUrl = baseUrl + HASH_PREFIX + encoded;

        try {
          window.history.replaceState(null, "", HASH_PREFIX + encoded);
        } catch (_) {}

        const copied = await copyToClipboard(shareUrl);
        showCopiedFeedback(ui.shareBtn, copied);
      } catch (_) {
        showCopiedFeedback(ui.shareBtn, false);
      }
    });

    // Reset button handler
    ui.resetBtn.addEventListener("click", () => {
      applyState(defaultState);
      ui.badge.classList.add("fm-hidden");
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch (_) {}
      markDirty();
    });

    // Load shared scenario from URL hash if present
    async function loadFromHash() {
      const hash = window.location.hash || "";
      if (!hash.startsWith(HASH_PREFIX)) return;
      const payload = hash.slice(HASH_PREFIX.length).trim();
      if (!payload) return;

      try {
        const decoded = await decodeState(payload);
        if (decoded && Array.isArray(decoded.f)) {
          applyState(decoded);
          ui.badge.classList.remove("fm-hidden");
          refreshCache();
        }
      } catch (_) {
        // Ignore malformed or manually edited hashes gracefully
      }
    }

    window.addEventListener("hashchange", loadFromHash);

    if (window.location.hash.startsWith(HASH_PREFIX)) {
      loadFromHash();
    } else {
      refreshCache();
    }
  }

  function getControls() {
    return Array.from(document.querySelectorAll(".grid input, .grid select, .grid textarea"));
  }

  function getTabs() {
    return Array.from(document.querySelectorAll(".tabs .tab-btn"));
  }

  function captureState() {
    const controls = getControls();
    const fields = controls.map(el => {
      if (el.type === "checkbox" || el.type === "radio") return el.checked ? 1 : 0;
      return el.value;
    });

    const state = { v: 1, f: fields };
    const tabs = getTabs();
    if (tabs.length > 0) {
      const activeIdx = tabs.findIndex(btn => btn.classList.contains("active"));
      if (activeIdx >= 0) state.t = activeIdx;
    }
    return state;
  }

  function applyState(state) {
    if (!state || !Array.isArray(state.f)) return;

    // 1. Restore active tab first (e.g. Compound Calculator modes)
    const tabs = getTabs();
    if (typeof state.t === "number" && tabs[state.t] && !tabs[state.t].classList.contains("active")) {
      tabs[state.t].click();
    }

    // 2. Restore form controls sequentially, only firing events when value actually changes
    const controls = getControls();
    let anyChanged = false;

    controls.forEach((el, idx) => {
      if (idx >= state.f.length) return;
      const targetVal = state.f[idx];

      if (el.type === "checkbox" || el.type === "radio") {
        const nextChecked = Boolean(targetVal);
        if (el.checked !== nextChecked) {
          el.checked = nextChecked;
          el.dispatchEvent(new Event("change", { bubbles: true }));
          anyChanged = true;
        }
      } else {
        const nextStr = String(targetVal ?? "");
        if (el.value !== nextStr) {
          el.value = nextStr;
          const evType = el.tagName === "SELECT" ? "change" : "input";
          el.dispatchEvent(new Event(evType, { bubbles: true }));
          anyChanged = true;
        }
      }
    });

    // Ensure calculation runs at least once if needed
    if (!anyChanged && controls.length > 0) {
      const first = controls[0];
      first.dispatchEvent(new Event(first.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    }
  }

  // --- Compression & Obfuscated URL-Safe Encoding ---

  function toBase64Url(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromBase64Url(str) {
    let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function xorMask(bytes) {
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      out[i] = bytes[i] ^ XOR_KEY.charCodeAt(i % XOR_KEY.length);
    }
    return out;
  }

  async function streamTransform(bytes, stream) {
    const writer = stream.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const chunks = [];
    const reader = stream.readable.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    const total = chunks.reduce((s, c) => s + c.length, 0);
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
    if (typeof CompressionStream === "function") {
      try {
        const compressed = await streamTransform(jsonBytes, new CompressionStream("deflate-raw"));
        return "z" + toBase64Url(compressed);
      } catch (_) {}
    }
    // Fallback for legacy browsers without CompressionStream
    return "x" + toBase64Url(xorMask(jsonBytes));
  }

  async function decodeState(token) {
    const mode = token.charAt(0);
    const raw = fromBase64Url(token.slice(1));
    let jsonBytes;

    if (mode === "z" && typeof DecompressionStream === "function") {
      jsonBytes = await streamTransform(raw, new DecompressionStream("deflate-raw"));
    } else if (mode === "x") {
      jsonBytes = xorMask(raw);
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

  function showCopiedFeedback(btn, ok) {
    if (btn._timer) clearTimeout(btn._timer);
    if (ok) {
      btn.classList.add("fm-copied");
      btn.innerHTML = `${CHECK_SVG}<span>Link Copied!</span>`;
    } else {
      btn.innerHTML = `${LINK_SVG}<span>URL Updated in Bar</span>`;
    }
    btn._timer = setTimeout(() => {
      btn.classList.remove("fm-copied");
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
        <button type="button" class="fm-share-btn" aria-label="Copy private link to this scenario">
          ${LINK_SVG}<span>Share Scenario</span>
        </button>
        <button type="button" class="fm-reset-btn" title="Reset inputs to default values">Reset</button>
      </div>
      <div class="fm-share-meta">
        <span class="fm-shared-badge fm-hidden">Shared scenario</span>
        <span class="fm-priv-note">Private link · Stays in browser</span>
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
