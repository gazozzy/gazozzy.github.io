(() => {
  "use strict";

  const STORAGE_KEY = "fm-theme";

  const SUN_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="4.2"/>' +
    '<path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>' +
    "</svg>";

  const MOON_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M20.4 14.6A8.5 8.5 0 0 1 9.4 3.6a8.5 8.5 0 1 0 11 11z"/>' +
    "</svg>";

  function getTheme() {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light" || attr === "dark") return attr;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch (_) {}
    return "dark";
  }

  function updateButton(btn, theme) {
    if (!btn) return;
    const isLight = theme === "light";
    btn.innerHTML = isLight ? MOON_SVG : SUN_SVG;
    btn.setAttribute("aria-pressed", isLight ? "true" : "false");
    const label = isLight ? "Switch to dark mode" : "Switch to light mode";
    btn.setAttribute("aria-label", label);
    btn.setAttribute("title", label);
  }

  function applyTheme(theme, persist) {
    const next = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch (_) {}
    }
    updateButton(document.getElementById("fm-theme-toggle"), next);
  }

  function init() {
    const nav = document.querySelector(".topnav");
    if (!nav) return;

    let btn = document.getElementById("fm-theme-toggle");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fm-theme-toggle";
      btn.id = "fm-theme-toggle";
      nav.appendChild(btn);
    }

    const current = getTheme();
    document.documentElement.setAttribute("data-theme", current);
    updateButton(btn, current);

    btn.addEventListener("click", () => {
      const next = getTheme() === "light" ? "dark" : "light";
      applyTheme(next, true);
    });

    window.addEventListener("storage", (ev) => {
      if (ev.key !== STORAGE_KEY) return;
      const next = ev.newValue === "light" ? "light" : "dark";
      applyTheme(next, false);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
