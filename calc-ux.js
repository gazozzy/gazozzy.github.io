(() => {
  "use strict";

  const MAX_UNDO_DEPTH = 10;

  function init() {
    const grid = document.querySelector(".grid");
    const hero = document.querySelector(".hero-result");
    if (!grid || !hero) return;

    let isProgrammatic = false;
    let isInputFocused = false;
    let isKeyboardOpen = false;
    let undoStack = [];

    // 1. Snapshot immutable HTML factory defaults for all controls inside .grid
    // (Uses defaultValue/defaultSelected/defaultChecked so an early #s= restore by share.js never pollutes defaults!)
    const factoryDefaults = new Map();
    grid.querySelectorAll("input, select, textarea").forEach(el => {
      if (!el.id) return;
      if (el.type === "checkbox" || el.type === "radio") {
        factoryDefaults.set(el.id, el.defaultChecked);
      } else if (el.tagName === "SELECT") {
        const defOpt = Array.from(el.options).find(o => o.defaultSelected) || el.options[0];
        factoryDefaults.set(el.id, defOpt ? defOpt.value : el.value);
      } else {
        factoryDefaults.set(el.id, el.defaultValue);
      }
    });

    const currencyEl = document.getElementById("currency");
    const getSym = () => (currencyEl ? currencyEl.value : "$");
    const isCurrencyEl = (el) => el && (el === currencyEl || el.id === "currency");

    // 1B. Calm Single-Tone Dark Custom Currency Dropdown (keeps native <select id="currency"> synced for share.js & math)
    let syncCurrencyUi = () => {};
    let closeCurMenu = () => {};
    if (currencyEl) {
      const curPill = currencyEl.closest(".ux-currency-pill");
      if (curPill && !curPill.classList.contains("is-enhanced")) {
        curPill.classList.add("is-enhanced");

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "ux-cur-trigger";
        trigger.setAttribute("aria-haspopup", "listbox");
        trigger.setAttribute("aria-expanded", "false");
        trigger.setAttribute("aria-label", "Currency");

        const labelSpan = document.createElement("span");
        labelSpan.className = "ux-cur-label";
        const caretSpan = document.createElement("span");
        caretSpan.className = "ux-cur-caret";
        caretSpan.setAttribute("aria-hidden", "true");
        caretSpan.textContent = "▾";
        trigger.appendChild(labelSpan);
        trigger.appendChild(caretSpan);

        const menu = document.createElement("ul");
        menu.className = "ux-cur-menu";
        menu.setAttribute("role", "listbox");
        menu.setAttribute("aria-label", "Currency");
        menu.hidden = true;

        const optButtons = Array.from(currencyEl.options).map(opt => {
          const li = document.createElement("li");
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ux-cur-opt";
          b.setAttribute("role", "option");
          b.setAttribute("aria-selected", "false");
          b.dataset.value = opt.value;
          b.textContent = opt.textContent.trim();
          li.appendChild(b);
          menu.appendChild(li);
          return b;
        });

        curPill.appendChild(trigger);
        curPill.appendChild(menu);

        syncCurrencyUi = () => {
          const curVal = currencyEl.value;
          let matchedText = curVal;
          optButtons.forEach(b => {
            const selected = b.dataset.value === curVal;
            b.setAttribute("aria-selected", String(selected));
            if (selected) matchedText = b.textContent;
          });
          labelSpan.textContent = matchedText;
        };

        closeCurMenu = (returnFocus = false) => {
          if (menu.hidden) return;
          menu.hidden = true;
          trigger.setAttribute("aria-expanded", "false");
          if (returnFocus) trigger.focus();
        };

        const openCurMenu = (focusSelected = false) => {
          if (typeof closePopover === "function") closePopover();
          menu.hidden = false;
          trigger.setAttribute("aria-expanded", "true");
          if (focusSelected) {
            const active = optButtons.find(b => b.getAttribute("aria-selected") === "true") || optButtons[0];
            if (active) active.focus();
          }
        };

        const toggleCurMenu = (focusSelected = false) => {
          if (menu.hidden) openCurMenu(focusSelected);
          else closeCurMenu(false);
        };

        trigger.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          toggleCurMenu(false);
        });

        trigger.addEventListener("keydown", (e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            openCurMenu(true);
          } else if (e.key === "Escape") {
            closeCurMenu(false);
          }
        });

        const pillLabel = curPill.querySelector("label");
        if (pillLabel) {
          pillLabel.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleCurMenu(false);
          });
        }

        optButtons.forEach((b, idx) => {
          b.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            currencyEl.value = b.dataset.value;
            currencyEl.dispatchEvent(new Event("change", { bubbles: true }));
            syncCurrencyUi();
            closeCurMenu(true);
          });
          b.addEventListener("keydown", (e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              optButtons[(idx + 1) % optButtons.length].focus();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              optButtons[(idx - 1 + optButtons.length) % optButtons.length].focus();
            } else if (e.key === "Home") {
              e.preventDefault();
              optButtons[0].focus();
            } else if (e.key === "End") {
              e.preventDefault();
              optButtons[optButtons.length - 1].focus();
            } else if (e.key === "Escape") {
              e.preventDefault();
              closeCurMenu(true);
            } else if (e.key === "Tab") {
              closeCurMenu(false);
            }
          });
        });

        document.addEventListener("click", (e) => {
          if (!menu.hidden && !curPill.contains(e.target)) {
            closeCurMenu(false);
          }
        });
        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape" && !menu.hidden) {
            closeCurMenu(true);
          }
        });

        currencyEl.addEventListener("change", syncCurrencyUi);
        syncCurrencyUi();
      }
    }

    // 2. Mount unified Example Scenario / Preset badge inside .fm-share-bar
    let stateBadge = null;
    function mountStateBadge() {
      const meta = document.querySelector(".fm-share-bar .fm-share-meta");
      if (!meta || stateBadge) return;
      stateBadge = document.createElement("span");
      stateBadge.className = "ux-state-badge";
      stateBadge.textContent = "Example scenario";
      meta.insertBefore(stateBadge, meta.firstChild);
      if (window.location.hash && window.location.hash.startsWith("#s=")) {
        stateBadge.classList.add("hidden");
      }
    }

    function setStateBadge(text, isPreset = false) {
      if (!stateBadge) mountStateBadge();
      if (!stateBadge) return;
      if (!text) {
        stateBadge.classList.add("hidden");
        stateBadge.classList.remove("is-preset");
        stateBadge.textContent = "";
      } else {
        stateBadge.textContent = text;
        stateBadge.classList.remove("hidden");
        stateBadge.classList.toggle("is-preset", Boolean(isPreset));
      }
    }

    // Wait one microtask/tick for share.js (also deferred) to mount .fm-share-bar
    mountStateBadge();
    if (!stateBadge) {
      setTimeout(mountStateBadge, 0);
      setTimeout(mountStateBadge, 80);
    }

    // 3. Calm Upward Floating ? Tooltip Popover Engine
    const popover = document.createElement("div");
    popover.id = "ux-popover";
    popover.className = "ux-popover";
    popover.setAttribute("role", "tooltip");
    popover.hidden = true;
    document.body.appendChild(popover);

    let activeTipBtn = null;
    let tipPinned = false;

    function closePopover() {
      if (activeTipBtn) {
        activeTipBtn.setAttribute("aria-expanded", "false");
        activeTipBtn = null;
      }
      tipPinned = false;
      popover.hidden = true;
    }

    function openPopover(btn, pinned = false) {
      const text = btn.dataset.tip;
      if (!text) return;
      if (activeTipBtn && activeTipBtn !== btn) {
        activeTipBtn.setAttribute("aria-expanded", "false");
      }
      activeTipBtn = btn;
      tipPinned = pinned;
      btn.setAttribute("aria-expanded", "true");
      popover.textContent = text;
      popover.hidden = false;

      const margin = 12;
      const availW = Math.max(180, Math.min(280, window.innerWidth - margin * 2));
      popover.style.maxWidth = availW + "px";

      const btnRect = btn.getBoundingClientRect();
      const popRect = popover.getBoundingClientRect();

      let left = btnRect.left + btnRect.width / 2 - popRect.width / 2;
      left = Math.max(margin, Math.min(left, window.innerWidth - popRect.width - margin));

      // Default: open UPWARD so input below label is never covered; flip downward only if clipped at top
      let top = btnRect.top - popRect.height - 8;
      if (top < margin) {
        top = Math.min(window.innerHeight - popRect.height - margin, btnRect.bottom + 8);
      }

      popover.style.left = Math.round(left) + "px";
      popover.style.top = Math.round(top) + "px";
    }

    grid.querySelectorAll(".ux-tip-btn").forEach(btn => {
      if (!btn.hasAttribute("aria-expanded")) btn.setAttribute("aria-expanded", "false");
      btn.addEventListener("mouseenter", () => {
        if (!tipPinned) openPopover(btn, false);
      });
      btn.addEventListener("mouseleave", () => {
        if (!tipPinned && activeTipBtn === btn) closePopover();
      });
      btn.addEventListener("focus", () => {
        if (!tipPinned) openPopover(btn, false);
      });
      btn.addEventListener("blur", () => {
        setTimeout(() => {
          if (!tipPinned && activeTipBtn === btn) closePopover();
        }, 80);
      });
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeTipBtn === btn && tipPinned) closePopover();
        else openPopover(btn, true);
      });
    });

    document.addEventListener("click", (e) => {
      if (!activeTipBtn) return;
      if (e.target.closest(".ux-tip-btn") || e.target.closest("#ux-popover")) return;
      closePopover();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && activeTipBtn) closePopover();
    });

    // 4. Advanced Assumptions Live Summary + Customized Counter
    const advPanels = Array.from(grid.querySelectorAll("details.ux-adv"));

    function formatTokenValue(raw, fmtKind, sym) {
      if (fmtKind === "money") {
        const n = parseFloat(raw);
        if (!Number.isFinite(n)) return sym + "0";
        return sym + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
      }
      if (fmtKind === "moneyK") {
        const n = parseFloat(raw);
        if (!Number.isFinite(n)) return sym + "0";
        if (Math.abs(n) >= 1000) {
          const k = n / 1000;
          return sym + (Number.isInteger(k) ? k : k.toFixed(1)) + "k";
        }
        return sym + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
      }
      if (fmtKind === "pct1") {
        const n = parseFloat(raw);
        return (Number.isFinite(n) ? n : 0).toFixed(1) + "%";
      }
      if (fmtKind === "pct2") {
        const n = parseFloat(raw);
        return (Number.isFinite(n) ? n : 0).toFixed(2) + "%";
      }
      if (fmtKind === "pct0") {
        const n = parseFloat(raw);
        return (Number.isFinite(n) ? n : 0).toFixed(0) + "%";
      }
      return String(raw ?? "");
    }

    function updateAdvPanels(autoOpenIfCustomized = false) {
      const sym = getSym();
      advPanels.forEach(details => {
        const sumEl = details.querySelector(".ux-adv-summary");
        const modEl = details.querySelector(".ux-adv-mod");
        const tpl = details.dataset.summaryTemplate || "";

        if (sumEl && tpl) {
          sumEl.textContent = tpl.replace(/\{([a-zA-Z0-9_-]+)(?::([a-zA-Z0-9]+))?\}/g, (_, id, fmtKind) => {
            if (id === "sym") return sym;
            const el = document.getElementById(id);
            if (!el) return "";
            return formatTokenValue(el.value, fmtKind || "", sym);
          });
        }

        let changed = 0;
        details.querySelectorAll("input, select, textarea").forEach(el => {
          if (!el.id || !factoryDefaults.has(el.id)) return;
          const defVal = factoryDefaults.get(el.id);
          const curVal = el.type === "checkbox" || el.type === "radio" ? el.checked : el.value;
          if (typeof defVal === "boolean") {
            if (curVal !== defVal) changed++;
          } else {
            const dn = Number(defVal);
            const cn = Number(curVal);
            const same =
              String(curVal) === String(defVal) ||
              (String(curVal).trim() !== "" && String(defVal).trim() !== "" && Number.isFinite(dn) && Number.isFinite(cn) && Math.abs(dn - cn) < 1e-9);
            if (!same) changed++;
          }
        });

        if (modEl) {
          modEl.textContent = changed + " customized";
          modEl.classList.toggle("visible", changed > 0);
        }
        if (autoOpenIfCustomized && changed > 0) {
          details.open = true;
        }
      });
    }

    // 5. Declarative Multi-Row Clear All + Per-Row (x) + LIFO Undo Stack
    const rowsContainer = grid.querySelector("[data-ux-rows]");
    let rowsMeta = null;

    if (rowsContainer) {
      const rowSel = rowsContainer.dataset.rowSelector || ".debt-row";
      const clearAllBtn = grid.querySelector("[data-ux-clear-all]");
      const undoBar = grid.querySelector("[data-ux-undo-bar]");
      const undoMsgEl = undoBar ? undoBar.querySelector("[data-ux-undo-msg]") : null;
      const undoBtn = undoBar ? undoBar.querySelector("[data-ux-undo-btn]") : null;
      const activeCountEl = grid.querySelector("[data-ux-active-count]");
      const activeFieldSels = (rowsContainer.dataset.activeField || ".d-bal")
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
      const nameFieldSel = rowsContainer.dataset.nameField || ".d-name";
      const nounParts = (rowsContainer.dataset.itemNoun || "debt|debts").split("|");
      const nounSingular = (nounParts[0] || "item").trim();
      const nounPlural = (nounParts[1] || nounSingular + "s").trim();
      const totalRows = rowsContainer.querySelectorAll(rowSel).length;

      const getRows = () => Array.from(rowsContainer.querySelectorAll(rowSel));

      const isRowActive = (row) =>
        activeFieldSels.some(sel => {
          const el = row.querySelector(sel);
          return el && (parseFloat(el.value) || 0) > 0;
        });

      const isInputNonEmpty = (el) => {
        if (el.dataset && el.dataset.clearValue !== undefined) {
          const cv = el.dataset.clearValue;
          if (el.type === "number" || el.type === "range") {
            return String(el.value).trim() !== String(cv).trim() && ((parseFloat(el.value) || 0) !== (parseFloat(cv) || 0) || String(el.value).trim() === "");
          }
          return String(el.value) !== String(cv);
        }
        if (el.tagName === "SELECT") return false;
        if (el.type === "checkbox" || el.type === "radio") return el.checked;
        if (el.type === "number" || el.type === "range") return (parseFloat(el.value) || 0) !== 0;
        return String(el.value).trim() !== "";
      };

      const clearControl = (el) => {
        if (el.dataset && el.dataset.clearValue !== undefined) {
          const cv = el.dataset.clearValue;
          if (el.tagName === "SELECT") {
            const valid = Array.from(el.options).some(o => o.value === cv);
            if (valid) el.value = cv;
          } else {
            el.value = cv;
          }
          return;
        }
        if (el.type === "checkbox" || el.type === "radio") el.checked = false;
        else if (el.type === "number" || el.type === "range") el.value = "0";
        else if (el.tagName !== "SELECT") el.value = "";
      };

      const dispatchChange = (el) => {
        const evName = el.tagName === "SELECT" || el.type === "checkbox" || el.type === "radio" ? "change" : "input";
        el.dispatchEvent(new Event(evName, { bubbles: true }));
      };

      const dispatchRowEvents = (rows) => {
        const firstInput = rows[0] && rows[0].querySelector("input, textarea");
        if (firstInput) dispatchChange(firstInput);
        const firstSelect = rows[0] && rows[0].querySelector("select");
        if (firstSelect) dispatchChange(firstSelect);
      };

      const captureRows = () =>
        getRows().map(row =>
          Array.from(row.querySelectorAll("input, select, textarea")).map(el =>
            el.type === "checkbox" || el.type === "radio" ? el.checked : el.value
          )
        );

      const applyRows = (snapshot) => {
        const rows = getRows();
        isProgrammatic = true;
        try {
          snapshot.forEach((vals, rIdx) => {
            if (!rows[rIdx]) return;
            const controls = Array.from(rows[rIdx].querySelectorAll("input, select, textarea"));
            controls.forEach((el, cIdx) => {
              if (vals[cIdx] === undefined) return;
              if (el.type === "checkbox" || el.type === "radio") el.checked = Boolean(vals[cIdx]);
              else el.value = String(vals[cIdx]);
            });
          });
          dispatchRowEvents(rows);
        } finally {
          isProgrammatic = false;
        }
        updateActiveCount();
      };

      const updateActiveCount = () => {
        if (!activeCountEl) return;
        const active = getRows().filter(isRowActive).length;
        activeCountEl.textContent = `${active} active of ${totalRows}`;
      };

      const renderUndoBar = () => {
        if (!undoBar || !undoMsgEl) return;
        if (undoStack.length === 0) {
          undoBar.classList.add("hidden");
          undoMsgEl.textContent = "";
          return;
        }
        const top = undoStack[undoStack.length - 1];
        undoMsgEl.textContent =
          undoStack.length > 1 ? `${top.msg} (${undoStack.length} undo steps)` : top.msg;
        undoBar.classList.remove("hidden");
      };

      const clearUndoStack = () => {
        undoStack.length = 0;
        renderUndoBar();
      };

      const pushUndo = (snap, msg) => {
        undoStack.push({ rows: snap, msg });
        if (undoStack.length > MAX_UNDO_DEPTH) undoStack.shift();
        renderUndoBar();
      };

      if (clearAllBtn) {
        clearAllBtn.addEventListener("click", () => {
          const rows = getRows();
          const anyNonEmpty = rows.some(row =>
            Array.from(row.querySelectorAll("input, select, textarea")).some(isInputNonEmpty)
          );
          if (!anyNonEmpty) return;

          const snap = captureRows();
          const activeCount = rows.filter(isRowActive).length;

          isProgrammatic = true;
          try {
            rows.forEach(row => {
              row.querySelectorAll("input, select, textarea").forEach(clearControl);
            });
            dispatchRowEvents(rows);
          } finally {
            isProgrammatic = false;
          }

          clearPresetSelection();
          setStateBadge("");
          updateActiveCount();
          const msg =
            activeCount > 0
              ? `Cleared ${activeCount} active ${activeCount > 1 ? nounPlural : nounSingular}.`
              : "Cleared all rows.";
          pushUndo(snap, msg);
        });
      }

      rowsContainer.querySelectorAll(".ux-row-clear").forEach((btn, idx) => {
        btn.addEventListener("click", () => {
          const row = btn.closest(rowSel);
          if (!row) return;
          const fields = Array.from(row.querySelectorAll("input, select, textarea"));
          if (!fields.some(isInputNonEmpty)) return;

          const snap = captureRows();
          const nameEl = row.querySelector(nameFieldSel);
          const rowName = nameEl ? nameEl.value.trim() : "";

          isProgrammatic = true;
          try {
            fields.forEach(clearControl);
            dispatchRowEvents([row]);
          } finally {
            isProgrammatic = false;
          }

          clearPresetSelection();
          setStateBadge("");
          updateActiveCount();
          pushUndo(snap, `Cleared row ${idx + 1}${rowName ? " (" + rowName + ")" : ""}.`);
        });
      });

      if (undoBtn) {
        undoBtn.addEventListener("click", () => {
          if (undoStack.length === 0) return;
          const entry = undoStack.pop();
          applyRows(entry.rows);
          renderUndoBar();
        });
      }

      rowsMeta = { updateActiveCount, clearUndoStack, getRows, rowSel };
      updateActiveCount();
    }

    // 6. Quick Presets Engine (Preserves #currency always!)
    const presetBtns = Array.from(grid.querySelectorAll(".ux-preset-btn"));

    function clearPresetSelection() {
      presetBtns.forEach(b => b.setAttribute("aria-pressed", "false"));
    }

    presetBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        isProgrammatic = true;
        let matchesDefault = false;
        try {
          if (btn.dataset.preset) {
            const data = JSON.parse(btn.dataset.preset);
            Object.entries(data).forEach(([id, val]) => {
              const el = document.getElementById(id);
              if (!el || isCurrencyEl(el)) return;
              el.value = String(val);
              const evName = el.tagName === "SELECT" ? "change" : "input";
              el.dispatchEvent(new Event(evName, { bubbles: true }));
            });
            matchesDefault = Object.entries(data).every(([id, val]) => {
              if (!factoryDefaults.has(id)) return false;
              const dv = factoryDefaults.get(id);
              return String(dv) === String(val) || (Number.isFinite(Number(dv)) && Number.isFinite(Number(val)) && Math.abs(Number(dv) - Number(val)) < 1e-9);
            });
          } else if (btn.dataset.presetRows && rowsMeta) {
            const cfg = JSON.parse(btn.dataset.presetRows);
            if (cfg.fields) {
              Object.entries(cfg.fields).forEach(([id, val]) => {
                const el = document.getElementById(id);
                if (!el || isCurrencyEl(el)) return;
                el.value = String(val);
                el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
              });
            }
            if (Array.isArray(cfg.rows)) {
              const rows = rowsMeta.getRows();
              cfg.rows.forEach((vals, rIdx) => {
                if (!rows[rIdx]) return;
                const inputs = Array.from(rows[rIdx].querySelectorAll("input, select, textarea"));
                vals.forEach((v, cIdx) => {
                  if (inputs[cIdx]) inputs[cIdx].value = String(v);
                });
              });
              const firstInput = rows[0] && rows[0].querySelector("input, textarea");
              if (firstInput) firstInput.dispatchEvent(new Event("input", { bubbles: true }));
              const firstSelect = rows[0] && rows[0].querySelector("select");
              if (firstSelect) firstSelect.dispatchEvent(new Event("change", { bubbles: true }));
            }
            matchesDefault = Boolean(cfg.isDefault);
            rowsMeta.updateActiveCount();
            rowsMeta.clearUndoStack();
          }
        } finally {
          isProgrammatic = false;
        }

        presetBtns.forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
        if (matchesDefault) setStateBadge("Example scenario", false);
        else setStateBadge("Preset: " + btn.textContent.trim(), true);
        updateAdvPanels(false);
        syncSticky();
      });
    });

    // 7. Manual Input & Share.js Event Listeners
    function handleUserChange(e) {
      if (isProgrammatic) return;
      const target = e.target;
      if (!target || !target.matches("input, select, textarea")) return;
      if (!isCurrencyEl(target)) {
        clearPresetSelection();
        setStateBadge("");
        if (rowsMeta) rowsMeta.clearUndoStack();
      }
      if (rowsMeta) rowsMeta.updateActiveCount();
      updateAdvPanels(false);
      syncSticky();
    }

    grid.addEventListener("input", handleUserChange);
    grid.addEventListener("change", handleUserChange);

    document.addEventListener("fm:state-applied", (e) => {
      const source = e && e.detail ? e.detail.source : "";
      if (rowsMeta) {
        rowsMeta.clearUndoStack();
        rowsMeta.updateActiveCount();
      }
      syncCurrencyUi();
      clearPresetSelection();
      if (source === "reset") {
        setStateBadge("Example scenario", false);
        updateAdvPanels(false);
      } else if (source === "hash") {
        setStateBadge("");
        updateAdvPanels(true);
      }
      syncSticky();
    });

    // 8. Keyboard-Safe, Non-Truncating Mobile Sticky Result Bar
    const stickyBar = document.createElement("div");
    stickyBar.id = "ux-sticky-bar";
    stickyBar.className = "ux-sticky-bar";
    stickyBar.setAttribute("aria-live", "polite");
    stickyBar.innerHTML = `
      <div class="ux-sticky-info">
        <span class="ux-sticky-lbl"></span>
        <span class="ux-sticky-val">—</span>
      </div>
      <button type="button" class="ux-sticky-jump">Results ↓</button>
    `;
    document.body.appendChild(stickyBar);
    document.body.classList.add("ux-has-sticky");

    const stickyLbl = stickyBar.querySelector(".ux-sticky-lbl");
    const stickyVal = stickyBar.querySelector(".ux-sticky-val");
    const stickyJump = stickyBar.querySelector(".ux-sticky-jump");
    const heroValEl = hero.querySelector(".value");

    stickyLbl.textContent = hero.dataset.stickyLabel || "Result";
    stickyJump.addEventListener("click", () => {
      hero.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    function isStackedMobileLayout() {
      const cols = getComputedStyle(grid).gridTemplateColumns.trim();
      if (!cols || cols === "none") return window.innerWidth <= 840;
      return cols.split(/\s+/).length === 1;
    }

    function syncSticky() {
      if (heroValEl) {
        const txt = heroValEl.textContent.trim();
        stickyVal.textContent = txt || "—";
        stickyVal.style.color = heroValEl.style.color || "";
      }
      const mobileStacked = isStackedMobileLayout();
      if (!mobileStacked || isInputFocused || isKeyboardOpen) {
        stickyBar.classList.remove("visible");
        return;
      }
      const rect = hero.getBoundingClientRect();
      const heroVisible = rect.top < window.innerHeight - 36 && rect.bottom > 20;
      stickyBar.classList.toggle("visible", !heroVisible);
    }

    if (heroValEl && typeof MutationObserver === "function") {
      const obs = new MutationObserver(syncSticky);
      obs.observe(heroValEl, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
    }

    document.addEventListener("focusin", (e) => {
      if (e.target && e.target.matches("input, select, textarea")) {
        isInputFocused = true;
        syncSticky();
      }
    });
    document.addEventListener("focusout", (e) => {
      if (e.target && e.target.matches("input, select, textarea")) {
        setTimeout(() => {
          const ae = document.activeElement;
          isInputFocused = Boolean(ae && ae.matches("input, select, textarea"));
          syncSticky();
        }, 60);
      }
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", () => {
        isKeyboardOpen = window.visualViewport.height < window.innerHeight * 0.78;
        syncSticky();
      });
    }
    window.addEventListener("scroll", () => { closePopover(); syncSticky(); }, { passive: true });
    window.addEventListener("resize", () => { closePopover(); syncSticky(); });

    // Initial sync (auto-open advanced panels if share.js already applied #s= before calc-ux.js init)
    updateAdvPanels(Boolean(window.location.hash && window.location.hash.startsWith("#s=")));
    syncSticky();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
