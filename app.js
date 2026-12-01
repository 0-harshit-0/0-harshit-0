/**
 * Harshit — Pure Dynamic Modal Vim Portfolio Engine
 * - Fetches live markdown buffers directly from github.com/0-harshit-0/0-harshit-0/main/blogs
 * - Caches fetched buffers in localStorage for instant repeat visits while staying live-synced
 * - Supports Normal, Insert, Visual, Visual-Line, Search, and Ex Command modes
 * - Supports creating ephemeral scratch files (:new) and importing local .md files (:import / drag-and-drop)
 */
(function () {
  "use strict";

  const GITHUB_RAW_BASE =
    "https://raw.githubusercontent.com/0-harshit-0/0-harshit-0/main/blogs/";
  const GITHUB_SYNC_FILES = [
    "about.md",
    "projects.md",
    "skills.md",
    "profiles.md",
    "games.md",
  ];

  const USER_EDIT_PREFIX = "harshit_vim_edit_v2_";
  const GH_CACHE_PREFIX = "harshit_vim_ghcache_v2_";
  const THEME_STORAGE_KEY = "harshit_vim_theme_v2";
  const THEMES = [
    "gruvbox",
    "nord",
    "dracula",
    "monokai",
    "solarized-light",
    "matrix",
  ];

  const HELP_CONTENT = [
    "┌──────────────────────────────────────────────────────────────┐",
    "│ VIM PORTFOLIO CHEAT SHEET — :help               [?]  vim 9.1 │",
    "├──────────────────────────────────────────────────────────────┤",
    "│                                                              │",
    "│  [Live GitHub Sync & Custom Files]                           │",
    "│    :sync      Re-fetch live .md files from Harshit's GitHub  │",
    "│    :new [f]   Create a new in-memory scratch buffer          │",
    "│    :import    Import a local .md/.txt file (or drag & drop)  │",
    "│    :bd        Close current scratch/imported buffer          │",
    "│                                                              │",
    "│  [Modes]                                                     │",
    "│    Esc        Return to NORMAL mode                          │",
    "│    i / a      Enter INSERT mode (before / after cursor)      │",
    "│    I / A      Insert at line start / append at line end      │",
    "│    o / O      Open new line below / above & enter INSERT     │",
    "│    v / V      Enter VISUAL / VISUAL-LINE selection mode      │",
    "│    :          Enter EX COMMAND mode                          │",
    "│    /          Search text forward in active buffer           │",
    "│                                                              │",
    "│  [Navigation & Editing]                                      │",
    "│    h j k l    Move Left / Down / Up / Right (or Arrow keys)  │",
    "│    w / b      Next word / previous word                      │",
    "│    0 / ^ / $  Line start / first non-blank / line end        │",
    "│    gg / G     Top of file / bottom of file                   │",
    "│    n / N      Next search match / previous search match      │",
    "│    x / r<c>   Delete char / replace char under cursor        │",
    "│    dd / yy    Delete (cut) line / Yank (copy) line           │",
    "│    p / P / J  Paste below / paste above / join lines         │",
    "│    u / Ctrl+r Undo / Redo changes                            │",
    "│                                                              │",
    "│  [Ex Commands]                                               │",
    "│    :e <file>  Open buffer (about, projects, skills,          │",
    "│               profiles, games, help, or any scratch tab)     │",
    "│    :bn / :bp  Next buffer / Previous buffer                  │",
    "│    :colo <t>  Switch theme (gruvbox, nord, dracula,          │",
    "│               monokai, solarized-light, matrix)              │",
    "│    :w / :e!   Save buffer edits locally / Reset to live      │",
    "│    :set rnu   Relative line numbers (:set nonu hides)        │",
    "│    :hire      Open Harshit's Upwork profile                  │",
    "│    :github    Open Harshit's GitHub profile                  │",
    "└──────────────────────────────────────────────────────────────┘",
  ];

  // DOM References
  const workspaceEl = document.getElementById("vimWorkspace");
  const editorEl = document.getElementById("vimEditorContainer");
  const hiddenInput = document.getElementById("vimHiddenInput");
  const tabsContainer = document.getElementById("vimTabs");
  const newScratchBtn = document.getElementById("newScratchBtn");
  const importMdBtn = document.getElementById("importMdBtn");
  const mdFileInput = document.getElementById("mdFileInput");
  const dropOverlayEl = document.getElementById("vimDropOverlay");
  const themeSelect = document.getElementById("themeSelect");
  const modePill = document.getElementById("vimModePill");
  const syncStatusEl = document.getElementById("vimSyncStatus");
  const fileInfoEl = document.getElementById("vimFileInfo");
  const fileTypeEl = document.getElementById("vimFileType");
  const themeBadgeEl = document.getElementById("vimThemeBadge");
  const scrollPctEl = document.getElementById("vimScrollPct");
  const cursorPosEl = document.getElementById("vimCursorPos");
  const cmdPrefixEl = document.getElementById("vimCmdPrefix");
  const cmdInputEl = document.getElementById("vimCmdInput");
  const messageEl = document.getElementById("vimMessage");

  // Editor State
  const buffers = new Map();
  const bufferOrder = [
    "about.md",
    "projects.md",
    "skills.md",
    "profiles.md",
    "games.md",
    "help.txt",
  ];

  let activeBufferName = "about.md";
  let mode = "NORMAL"; // NORMAL | INSERT | VISUAL | V-LINE | COMMAND | SEARCH
  let cursor = { row: 0, col: 0 };
  let visualAnchor = null;
  let pendingOperator = ""; // "", "d", "y", "g", "r"
  let register = { type: "line", content: "" };
  let searchQuery = "";
  let searchMatches = [];
  let lineNumberMode = "number"; // "number" | "relativenumber" | "nonumber"
  let currentTheme = "gruvbox";
  let scratchCounter = 1;

  function decodeHtmlEntities(str) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = str;
    return textarea.value;
  }

  function makeLoadingPlaceholder(filename) {
    return [
      "┌──────────────────────────────────────────────────────────────┐",
      `│ Fetching ${filename.padEnd(51, " ")} │`,
      "│ Source: github.com/0-harshit-0/0-harshit-0/main/blogs/       │",
      "└──────────────────────────────────────────────────────────────┘",
    ];
  }

  function makeOfflineFallback(filename) {
    return [
      "┌──────────────────────────────────────────────────────────────┐",
      `│ Unable to fetch ${filename.padEnd(44, " ")} │`,
      "│ Run :sync to retry or visit github.com/0-harshit-0/0-harshit-0│",
      "└──────────────────────────────────────────────────────────────┘",
    ];
  }

  // Parse raw GitHub markdown/HTML or user-imported markdown into clean lines + clickable links
  function parseBufferDocument(rawText) {
    let cleaned = rawText
      .replace(/^\s*<pre[^>]*>/i, "")
      .replace(/<\/pre>\s*$/i, "");

    const links = [];

    // Extract HTML <a href="...">label</a> links
    cleaned = cleaned.replace(
      /<a\s+[^>]*href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gi,
      (_, url, innerLabel) => {
        const label = decodeHtmlEntities(
          innerLabel.replace(/<[^>]+>/g, ""),
        ).trim();
        if (label && url && !url.startsWith("/blogs/")) {
          links.push({ label, url });
        }
        return label;
      },
    );

    // Extract standard Markdown [label](https://...) links
    cleaned = cleaned.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      (_, label, url) => {
        if (label && url) {
          links.push({ label, url });
        }
        return label;
      },
    );

    cleaned = decodeHtmlEntities(cleaned)
      .replace(/\r\n/g, "\n")
      .replace(/^\n+|\n+$/g, "");
    const lines = cleaned.length ? cleaned.split("\n") : [""];
    return { lines, links };
  }

  // Initialize dynamic buffers from local cache (if available) + loading placeholders
  function initDynamicBuffers() {
    GITHUB_SYNC_FILES.forEach((filename) => {
      let cachedRaw = null;
      let userEditedLines = null;

      try {
        cachedRaw = localStorage.getItem(GH_CACHE_PREFIX + filename);
        const storedEdit = localStorage.getItem(USER_EDIT_PREFIX + filename);
        if (storedEdit) {
          const parsed = JSON.parse(storedEdit);
          if (Array.isArray(parsed) && parsed.length > 0) {
            userEditedLines = parsed;
          }
        }
      } catch (_) {}

      const parsedCache = cachedRaw ? parseBufferDocument(cachedRaw) : null;
      const baseLines = parsedCache
        ? parsedCache.lines
        : makeLoadingPlaceholder(filename);

      buffers.set(filename, {
        name: filename,
        filetype: "markdown",
        ephemeral: false,
        loadedFromGitHub: Boolean(parsedCache),
        originalLines: [...baseLines],
        lines: userEditedLines ? [...userEditedLines] : [...baseLines],
        links: parsedCache ? parsedCache.links : [],
        modified: Boolean(userEditedLines),
        undoStack: [],
        redoStack: [],
        cursor: { row: 0, col: 0 },
      });
    });

    buffers.set("help.txt", {
      name: "help.txt",
      filetype: "help",
      ephemeral: false,
      loadedFromGitHub: true,
      originalLines: [...HELP_CONTENT],
      lines: [...HELP_CONTENT],
      links: [],
      modified: false,
      undoStack: [],
      redoStack: [],
      cursor: { row: 0, col: 0 },
    });
  }

  // Fetch live Markdown files directly from Harshit's GitHub repository
  async function syncFromGitHub(forceReset = false) {
    if (syncStatusEl) {
      syncStatusEl.textContent = "github:syncing";
    }

    const results = await Promise.allSettled(
      GITHUB_SYNC_FILES.map(async (filename) => {
        const res = await fetch(GITHUB_RAW_BASE + filename, {
          cache: "no-cache",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rawText = await res.text();
        try {
          localStorage.setItem(GH_CACHE_PREFIX + filename, rawText);
        } catch (_) {}
        return { filename, ...parseBufferDocument(rawText) };
      }),
    );

    let syncedCount = 0;
    results.forEach((result, idx) => {
      const filename = GITHUB_SYNC_FILES[idx];
      const buf = buffers.get(filename);
      if (!buf) return;

      if (result.status === "fulfilled") {
        const { lines, links } = result.value;
        syncedCount += 1;
        buf.loadedFromGitHub = true;
        buf.originalLines = [...lines];
        buf.links = links;

        if (!buf.modified || forceReset) {
          buf.lines = [...lines];
          buf.modified = false;
          buf.undoStack = [];
          buf.redoStack = [];
          if (forceReset) {
            try {
              localStorage.removeItem(USER_EDIT_PREFIX + filename);
            } catch (_) {}
          }
        }
      } else if (!buf.loadedFromGitHub && !buf.modified) {
        buf.lines = makeOfflineFallback(filename);
        buf.originalLines = [...buf.lines];
      }
    });

    if (syncStatusEl) {
      syncStatusEl.textContent =
        syncedCount > 0
          ? `github:live (${syncedCount}/${GITHUB_SYNC_FILES.length})`
          : "github:offline";
    }

    rebuildTabBar();
    recomputeSearchMatches();
    clampCursor();
    renderEditor();

    if (forceReset) {
      setMessage(
        syncedCount > 0
          ? `Synced ${syncedCount} live files from github.com/0-harshit-0/0-harshit-0`
          : "Could not reach GitHub — check network or try :sync again",
        syncedCount === 0,
      );
    }
  }

  function getBuf() {
    return buffers.get(activeBufferName);
  }

  function setMessage(text, isError = false) {
    messageEl.textContent = text;
    messageEl.classList.toggle("is-error", isError);
  }

  function pushUndo(buf) {
    buf.undoStack.push({
      lines: [...buf.lines],
      cursor: { ...cursor },
    });
    if (buf.undoStack.length > 80) {
      buf.undoStack.shift();
    }
    buf.redoStack = [];
    buf.modified = true;
    rebuildTabBar();
  }

  function clampCursor() {
    const buf = getBuf();
    if (!buf.lines.length) {
      buf.lines = [""];
    }
    cursor.row = Math.max(0, Math.min(cursor.row, buf.lines.length - 1));
    const lineLen = buf.lines[cursor.row].length;
    const maxCol = mode === "INSERT" ? lineLen : Math.max(0, lineLen - 1);
    cursor.col = Math.max(0, Math.min(cursor.col, maxCol));
    buf.cursor = { ...cursor };
  }

  function setMode(newMode) {
    mode = newMode;
    pendingOperator = "";
    modePill.textContent = newMode;
    modePill.setAttribute("data-mode", newMode);

    if (newMode === "VISUAL" || newMode === "V-LINE") {
      visualAnchor = { ...cursor };
    } else {
      visualAnchor = null;
    }

    if (newMode === "INSERT") {
      const buf = getBuf();
      setMessage(
        buf && buf.ephemeral
          ? "-- INSERT (Scratch buffer: in-memory only) --"
          : "-- INSERT --",
      );
      hiddenInput.value = "";
      hiddenInput.focus({ preventScroll: true });
    } else if (newMode === "COMMAND" || newMode === "SEARCH") {
      cmdPrefixEl.textContent = newMode === "COMMAND" ? ":" : "/";
      cmdInputEl.value = "";
      cmdInputEl.classList.remove("is-hidden");
      messageEl.style.display = "none";
      cmdInputEl.focus();
    } else {
      cmdPrefixEl.textContent = "";
      cmdInputEl.classList.add("is-hidden");
      messageEl.style.display = "";
      workspaceEl.focus({ preventScroll: true });
    }

    clampCursor();
    renderEditor();
  }

  // Create a brand-new ephemeral scratch or imported buffer (never saved to storage)
  function createEphemeralBuffer(
    rawName,
    lines = [""],
    links = [],
    enterInsert = false,
  ) {
    let baseName = (rawName || "").trim();
    if (!baseName) {
      baseName = `scratch-${scratchCounter}.md`;
      scratchCounter += 1;
    } else if (!baseName.includes(".")) {
      baseName += ".md";
    }

    let uniqueName = baseName;
    let suffix = 2;
    while (buffers.has(uniqueName)) {
      const dotIdx = baseName.lastIndexOf(".");
      uniqueName =
        dotIdx > 0
          ? `${baseName.slice(0, dotIdx)}-${suffix}${baseName.slice(dotIdx)}`
          : `${baseName}-${suffix}`;
      suffix += 1;
    }

    buffers.set(uniqueName, {
      name: uniqueName,
      filetype: uniqueName.endsWith(".md") ? "markdown" : "text",
      ephemeral: true,
      loadedFromGitHub: true,
      originalLines: [...lines],
      lines: [...lines],
      links,
      modified: false,
      undoStack: [],
      redoStack: [],
      cursor: { row: 0, col: 0 },
    });

    bufferOrder.push(uniqueName);
    switchBuffer(uniqueName);

    if (enterInsert) {
      setMode("INSERT");
    } else {
      setMessage(
        `"${uniqueName}" [Scratch Buffer] — in-memory only (not saved)`,
      );
    }
  }

  function closeBuffer(targetName) {
    const buf = buffers.get(targetName);
    if (!buf) return;
    if (!buf.ephemeral) {
      setMessage(
        `E444: Core buffer "${targetName}" is pinned — use :new or :import for temporary files`,
        true,
      );
      return;
    }

    const idx = bufferOrder.indexOf(targetName);
    buffers.delete(targetName);
    if (idx !== -1) {
      bufferOrder.splice(idx, 1);
    }

    if (activeBufferName === targetName) {
      const fallback = bufferOrder[Math.max(0, idx - 1)] || "about.md";
      switchBuffer(fallback);
    } else {
      rebuildTabBar();
    }
    setMessage(`Closed scratch buffer "${targetName}"`);
  }

  function handleImportedFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const { lines, links } = parseBufferDocument(text);
      createEphemeralBuffer(file.name, lines, links, false);
      setMessage(
        `Imported "${file.name}" (${lines.length}L) into temporary buffer — nothing uploaded or saved`,
      );
    };
    reader.onerror = () => {
      setMessage(`E484: Failed to read local file "${file.name}"`, true);
    };
    reader.readAsText(file);
  }

  function switchBuffer(targetName) {
    if (!buffers.has(targetName)) {
      setMessage(`E484: Can't open file ${targetName}`, true);
      return;
    }
    const current = getBuf();
    if (current) {
      current.cursor = { ...cursor };
    }
    activeBufferName = targetName;
    const next = getBuf();
    cursor = { ...next.cursor };
    rebuildTabBar();
    recomputeSearchMatches();
    clampCursor();
    renderEditor();
    setMessage(
      next.ephemeral
        ? `"${next.name}" [Scratch] ${next.lines.length}L`
        : `"${next.name}" ${next.lines.length}L`,
    );
  }

  function applyTheme(themeName) {
    const clean = themeName.trim().toLowerCase();
    if (!THEMES.includes(clean)) {
      setMessage(
        `E185: Cannot find color scheme '${themeName}'. Try: ${THEMES.join(", ")}`,
        true,
      );
      return;
    }
    currentTheme = clean;
    document.documentElement.setAttribute("data-theme", clean);
    if (themeSelect) themeSelect.value = clean;
    if (themeBadgeEl) themeBadgeEl.textContent = clean;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, clean);
    } catch (_) {}
    setMessage(`colorscheme ${clean}`);
  }

  function rebuildTabBar() {
    tabsContainer.innerHTML = "";
    bufferOrder.forEach((name, idx) => {
      const buf = buffers.get(name);
      if (!buf) return;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vim-tab";
      btn.setAttribute("data-buf", name);
      if (name === activeBufferName) {
        btn.classList.add("is-active");
        btn.setAttribute("aria-current", "page");
      }

      const idxSpan = document.createElement("span");
      idxSpan.className = "vim-tab__idx";
      idxSpan.textContent = name === "help.txt" ? "?" : String(idx + 1);

      const nameSpan = document.createElement("span");
      nameSpan.className = "vim-tab__name";
      nameSpan.textContent = name;

      const modSpan = document.createElement("span");
      modSpan.className = "vim-tab__mod";
      modSpan.setAttribute("aria-hidden", "true");
      modSpan.textContent = buf.modified ? "[+]" : buf.ephemeral ? "[tmp]" : "";

      btn.appendChild(idxSpan);
      btn.appendChild(nameSpan);
      btn.appendChild(modSpan);

      if (buf.ephemeral) {
        const closeSpan = document.createElement("span");
        closeSpan.className = "vim-tab__close";
        closeSpan.textContent = "×";
        closeSpan.title = "Close scratch buffer (:bd)";
        closeSpan.setAttribute("data-close-buf", name);
        btn.appendChild(closeSpan);
      }

      tabsContainer.appendChild(btn);
    });
  }

  function findLineLinkRanges(lineText, links) {
    const ranges = [];
    if (!links || !links.length) return ranges;

    links.forEach(({ label, url }) => {
      let startIdx = 0;
      while (startIdx < lineText.length) {
        const found = lineText.indexOf(label, startIdx);
        if (found === -1) break;
        ranges.push({
          start: found,
          end: found + label.length,
          url,
        });
        startIdx = found + label.length;
      }
    });
    return ranges;
  }

  function getVisualBounds() {
    if (!visualAnchor || (mode !== "VISUAL" && mode !== "V-LINE")) return null;
    const startBeforeEnd =
      visualAnchor.row < cursor.row ||
      (visualAnchor.row === cursor.row && visualAnchor.col <= cursor.col);
    return startBeforeEnd
      ? { start: visualAnchor, end: cursor }
      : { start: cursor, end: visualAnchor };
  }

  function recomputeSearchMatches() {
    searchMatches = [];
    if (!searchQuery) return;
    const buf = getBuf();
    const needle = searchQuery.toLowerCase();
    buf.lines.forEach((line, row) => {
      const hay = line.toLowerCase();
      let idx = 0;
      while (idx < hay.length) {
        const hit = hay.indexOf(needle, idx);
        if (hit === -1) break;
        searchMatches.push({ row, start: hit, end: hit + needle.length });
        idx = hit + Math.max(1, needle.length);
      }
    });
  }

  function jumpToSearchMatch(direction = 1) {
    if (!searchMatches.length) {
      setMessage(`E486: Pattern not found: ${searchQuery}`, true);
      return;
    }
    if (direction > 0) {
      const next =
        searchMatches.find(
          (m) =>
            m.row > cursor.row ||
            (m.row === cursor.row && m.start > cursor.col),
        ) || searchMatches[0];
      cursor = { row: next.row, col: next.start };
    } else {
      const reversed = [...searchMatches].reverse();
      const prev =
        reversed.find(
          (m) =>
            m.row < cursor.row ||
            (m.row === cursor.row && m.start < cursor.col),
        ) || reversed[0];
      cursor = { row: prev.row, col: prev.start };
    }
    clampCursor();
    renderEditor();
    scrollCursorIntoView();
  }

  function buildLineContentNode(lineText, rowIndex, links) {
    const container = document.createElement("span");
    const isBoxLine = /^[┌┐└┘├┤│─~]/.test(lineText.trimStart());
    container.className = isBoxLine
      ? "vim-content vim-content--box"
      : "vim-content";

    const isCursorRow = rowIndex === cursor.row;
    const linkRanges = findLineLinkRanges(lineText, links);
    const visualBounds = getVisualBounds();
    const rowSearchHits = searchMatches.filter((m) => m.row === rowIndex);

    const renderLen =
      isCursorRow && cursor.col >= lineText.length
        ? lineText.length + 1
        : Math.max(1, lineText.length);

    let i = 0;
    while (i < renderLen) {
      const ch = i < lineText.length ? lineText[i] : " ";
      const isCursorCell = isCursorRow && i === cursor.col;
      const activeLink = linkRanges.find((r) => i >= r.start && i < r.end);
      const isSearchHit = rowSearchHits.some((h) => i >= h.start && i < h.end);

      let isVisualCell = false;
      if (visualBounds && mode === "VISUAL") {
        const { start, end } = visualBounds;
        if (rowIndex > start.row && rowIndex < end.row) {
          isVisualCell = true;
        } else if (rowIndex === start.row && rowIndex === end.row) {
          isVisualCell = i >= start.col && i <= end.col;
        } else if (rowIndex === start.row) {
          isVisualCell = i >= start.col;
        } else if (rowIndex === end.row) {
          isVisualCell = i <= end.col;
        }
      }

      if (isCursorCell) {
        const curSpan = document.createElement("span");
        curSpan.className =
          mode === "INSERT"
            ? "vim-cursor vim-cursor--insert"
            : pendingOperator === "r"
              ? "vim-cursor vim-cursor--replace"
              : "vim-cursor";
        curSpan.textContent = ch;
        curSpan.dataset.col = String(i);
        if (activeLink) {
          const a = document.createElement("a");
          a.href = activeLink.url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.className = "vim-link";
          a.appendChild(curSpan);
          container.appendChild(a);
        } else {
          container.appendChild(curSpan);
        }
        i += 1;
        continue;
      }

      let runEnd = i + 1;
      while (runEnd < renderLen) {
        if (isCursorRow && runEnd === cursor.col) break;
        const nextLink = linkRanges.find(
          (r) => runEnd >= r.start && runEnd < r.end,
        );
        const nextSearch = rowSearchHits.some(
          (h) => runEnd >= h.start && runEnd < h.end,
        );
        let nextVisual = false;
        if (visualBounds && mode === "VISUAL") {
          const { start, end } = visualBounds;
          if (rowIndex > start.row && rowIndex < end.row) nextVisual = true;
          else if (rowIndex === start.row && rowIndex === end.row)
            nextVisual = runEnd >= start.col && runEnd <= end.col;
          else if (rowIndex === start.row) nextVisual = runEnd >= start.col;
          else if (rowIndex === end.row) nextVisual = runEnd <= end.col;
        }

        if (
          nextLink !== activeLink ||
          nextSearch !== isSearchHit ||
          nextVisual !== isVisualCell
        ) {
          break;
        }
        runEnd += 1;
      }

      const sliceText =
        i < lineText.length
          ? lineText.slice(i, Math.min(runEnd, lineText.length))
          : " ";

      if (activeLink) {
        const a = document.createElement("a");
        a.href = activeLink.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.className = "vim-link";
        if (isSearchHit) a.classList.add("vim-search-hit");
        if (isVisualCell) a.classList.add("vim-visual-span");
        a.textContent = sliceText;
        a.dataset.colStart = String(i);
        container.appendChild(a);
      } else if (isSearchHit || isVisualCell) {
        const span = document.createElement("span");
        if (isSearchHit) span.classList.add("vim-search-hit");
        if (isVisualCell) span.classList.add("vim-visual-span");
        span.textContent = sliceText;
        span.dataset.colStart = String(i);
        container.appendChild(span);
      } else {
        container.appendChild(document.createTextNode(sliceText));
      }

      i = runEnd;
    }

    return container;
  }

  function renderEditor() {
    const buf = getBuf();
    const frag = document.createDocumentFragment();
    const visualBounds = getVisualBounds();

    buf.lines.forEach((lineText, rowIdx) => {
      const rowEl = document.createElement("div");
      rowEl.className = "vim-line";
      rowEl.dataset.row = String(rowIdx);

      if (rowIdx === cursor.row) {
        rowEl.classList.add("is-current-line");
      }
      if (
        visualBounds &&
        mode === "V-LINE" &&
        rowIdx >= visualBounds.start.row &&
        rowIdx <= visualBounds.end.row
      ) {
        rowEl.classList.add("is-visual-line");
      }

      const gutterEl = document.createElement("span");
      if (lineNumberMode === "nonumber") {
        gutterEl.className = "vim-gutter vim-gutter--hidden";
        gutterEl.textContent = " ";
      } else {
        gutterEl.className = "vim-gutter";
        if (lineNumberMode === "relativenumber" && rowIdx !== cursor.row) {
          gutterEl.textContent = String(Math.abs(rowIdx - cursor.row));
        } else {
          gutterEl.textContent = String(rowIdx + 1);
        }
      }

      const contentEl = buildLineContentNode(lineText, rowIdx, buf.links);
      rowEl.appendChild(gutterEl);
      rowEl.appendChild(contentEl);
      frag.appendChild(rowEl);
    });

    const fillerCount = Math.max(4, 28 - buf.lines.length);
    for (let t = 0; t < fillerCount; t += 1) {
      const tildeRow = document.createElement("div");
      tildeRow.className = "vim-line";
      const gutter = document.createElement("span");
      gutter.className = "vim-gutter";
      gutter.textContent = "~";
      const spacer = document.createElement("span");
      spacer.className = "vim-content vim-content--tilde";
      spacer.textContent = " ";
      tildeRow.appendChild(gutter);
      tildeRow.appendChild(spacer);
      frag.appendChild(tildeRow);
    }

    editorEl.innerHTML = "";
    editorEl.appendChild(frag);

    const tag = buf.ephemeral ? " [Scratch]" : buf.modified ? " [+]" : "";
    fileInfoEl.textContent = `${buf.name}${tag}`;
    fileTypeEl.textContent = buf.filetype;
    cursorPosEl.textContent = `Ln ${cursor.row + 1}, Col ${cursor.col + 1}`;

    if (buf.lines.length <= 1 || cursor.row === 0) {
      scrollPctEl.textContent = "Top";
    } else if (cursor.row >= buf.lines.length - 1) {
      scrollPctEl.textContent = "Bot";
    } else {
      const pct = Math.round(((cursor.row + 1) / buf.lines.length) * 100);
      scrollPctEl.textContent = `${pct}%`;
    }
  }

  function scrollCursorIntoView() {
    const activeRowEl = editorEl.querySelector(".vim-line.is-current-line");
    if (activeRowEl) {
      activeRowEl.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function moveWordForward() {
    const buf = getBuf();
    const line = buf.lines[cursor.row];
    const rest = line.slice(cursor.col);
    const match = rest.match(/^\S*\s+/);
    if (match && cursor.col + match[0].length < line.length) {
      cursor.col += match[0].length;
    } else if (cursor.row < buf.lines.length - 1) {
      cursor.row += 1;
      const nextLine = buf.lines[cursor.row];
      const leadSpace = nextLine.match(/^\s*/);
      cursor.col = leadSpace ? leadSpace[0].length : 0;
    } else {
      cursor.col = Math.max(0, line.length - 1);
    }
  }

  function moveWordBackward() {
    const buf = getBuf();
    const line = buf.lines[cursor.row];
    if (cursor.col === 0) {
      if (cursor.row > 0) {
        cursor.row -= 1;
        cursor.col = Math.max(0, buf.lines[cursor.row].length - 1);
      }
      return;
    }
    const before = line.slice(0, cursor.col);
    const match = before.match(/(\S+\s*)$/);
    if (match) {
      cursor.col -= match[1].length;
    } else {
      cursor.col = 0;
    }
  }

  // Execute Ex Commands
  function executeExCommand(rawCmd) {
    const trimmed = rawCmd.trim();
    if (!trimmed) return;

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0];
    const arg = parts.slice(1).join(" ");

    if (cmd === "new" || cmd === "enew" || cmd === "tabnew") {
      createEphemeralBuffer(arg, [""], [], true);
      return;
    }

    if (cmd === "import" || cmd === "r" || cmd === "read") {
      if (mdFileInput) {
        mdFileInput.value = "";
        mdFileInput.click();
        setMessage(
          "Select a .md or .txt file to import into a temporary buffer...",
        );
      }
      return;
    }

    if (cmd === "bd" || cmd === "bdelete" || cmd === "bw") {
      closeBuffer(activeBufferName);
      return;
    }

    if (cmd === "sync" || cmd === "fetch") {
      syncFromGitHub(true);
      return;
    }

    if (cmd === "w" || cmd === "write") {
      const buf = getBuf();
      if (buf.ephemeral) {
        setMessage(
          `"${buf.name}" [Scratch Buffer] — in-memory session only (nothing saved)`,
        );
        return;
      }
      try {
        localStorage.setItem(
          USER_EDIT_PREFIX + buf.name,
          JSON.stringify(buf.lines),
        );
      } catch (_) {}
      const bytes = buf.lines.join("\n").length;
      setMessage(`"${buf.name}" ${buf.lines.length}L, ${bytes}B written`);
      return;
    }

    if (cmd === "e!" || cmd === "reset") {
      const buf = getBuf();
      pushUndo(buf);
      buf.lines = [...buf.originalLines];
      buf.modified = false;
      if (!buf.ephemeral) {
        try {
          localStorage.removeItem(USER_EDIT_PREFIX + buf.name);
        } catch (_) {}
      }
      rebuildTabBar();
      clampCursor();
      renderEditor();
      setMessage(`"${buf.name}" restored to live GitHub content`);
      return;
    }

    if (cmd === "e" || cmd === "edit" || cmd === "b" || cmd === "buffer") {
      if (!arg) {
        setMessage(`"${activeBufferName}" [modified=${getBuf().modified}]`);
        return;
      }
      const match = bufferOrder.find(
        (name) =>
          name === arg || name.toLowerCase().startsWith(arg.toLowerCase()),
      );
      if (match) {
        switchBuffer(match);
      } else {
        setMessage(
          `E484: Buffer "${arg}" not open — run :new ${arg} to create it`,
          true,
        );
      }
      return;
    }

    if (cmd === "bn" || cmd === "bnext") {
      const idx = bufferOrder.indexOf(activeBufferName);
      switchBuffer(bufferOrder[(idx + 1) % bufferOrder.length]);
      return;
    }

    if (cmd === "bp" || cmd === "bprev" || cmd === "bprevious") {
      const idx = bufferOrder.indexOf(activeBufferName);
      switchBuffer(
        bufferOrder[(idx - 1 + bufferOrder.length) % bufferOrder.length],
      );
      return;
    }

    if (cmd === "ls" || cmd === "buffers") {
      const summary = bufferOrder
        .map((n, i) => `${i + 1}${n === activeBufferName ? "%a" : "  "} "${n}"`)
        .join(" | ");
      setMessage(summary);
      return;
    }

    if (cmd === "colo" || cmd === "colorscheme") {
      if (!arg) {
        const nextIdx = (THEMES.indexOf(currentTheme) + 1) % THEMES.length;
        applyTheme(THEMES[nextIdx]);
      } else {
        applyTheme(arg);
      }
      return;
    }

    if (cmd === "set") {
      if (arg === "nu" || arg === "number") {
        lineNumberMode = "number";
        renderEditor();
        setMessage("set number");
      } else if (arg === "nonu" || arg === "nonumber") {
        lineNumberMode = "nonumber";
        renderEditor();
        setMessage("set nonumber");
      } else if (arg === "rnu" || arg === "relativenumber") {
        lineNumberMode = "relativenumber";
        renderEditor();
        setMessage("set relativenumber");
      } else if (arg === "nornu" || arg === "norelativenumber") {
        lineNumberMode = "number";
        renderEditor();
        setMessage("set norelativenumber");
      } else {
        setMessage(`E518: Unknown option: ${arg}`, true);
      }
      return;
    }

    if (cmd === "h" || cmd === "help") {
      switchBuffer("help.txt");
      return;
    }

    if (cmd === "hire" || cmd === "upwork") {
      window.open(
        "https://www.upwork.com/freelancers/~0176e6bae15473d94f",
        "_blank",
        "noopener,noreferrer",
      );
      setMessage("Opened Harshit's Upwork profile in a new tab");
      return;
    }

    if (cmd === "github") {
      window.open(
        "https://github.com/0-harshit-0",
        "_blank",
        "noopener,noreferrer",
      );
      setMessage("Opened Harshit's GitHub profile in a new tab");
      return;
    }

    if (cmd === "wq") {
      executeExCommand("w");
      return;
    }

    if (cmd === "q" || cmd === "quit") {
      if (getBuf().ephemeral) {
        closeBuffer(activeBufferName);
        return;
      }
      if (getBuf().modified) {
        setMessage(
          "E37: No write since last change (add ! to override, or run :hire)",
          true,
        );
      } else {
        setMessage(
          "E444: Cannot close last window — try :new, :import, :colo dracula, or :hire",
          true,
        );
      }
      return;
    }

    if (cmd === "q!") {
      if (getBuf().ephemeral) {
        closeBuffer(activeBufferName);
      } else {
        executeExCommand("e!");
      }
      return;
    }

    if (/^\d+$/.test(cmd)) {
      const targetRow = parseInt(cmd, 10) - 1;
      cursor.row = targetRow;
      clampCursor();
      renderEditor();
      scrollCursorIntoView();
      return;
    }

    setMessage(`E492: Not an editor command: ${trimmed}`, true);
  }

  function insertTextAtCursor(text) {
    const buf = getBuf();
    pushUndo(buf);
    const line = buf.lines[cursor.row];
    const before = line.slice(0, cursor.col);
    const after = line.slice(cursor.col);

    if (text.includes("\n")) {
      const parts = text.split("\n");
      buf.lines[cursor.row] = before + parts[0];
      const middle = parts.slice(1, -1);
      const last = parts[parts.length - 1] + after;
      buf.lines.splice(cursor.row + 1, 0, ...middle, last);
      cursor.row += parts.length - 1;
      cursor.col = parts[parts.length - 1].length;
    } else {
      buf.lines[cursor.row] = before + text + after;
      cursor.col += text.length;
    }
    clampCursor();
    renderEditor();
    scrollCursorIntoView();
  }

  function handleKeyDown(e) {
    if (
      e.metaKey ||
      (e.ctrlKey && !["r", "d", "u", "["].includes(e.key.toLowerCase()))
    ) {
      return;
    }

    if (document.activeElement === themeSelect) {
      if (e.key === "Escape") {
        setMode("NORMAL");
      }
      return;
    }

    if (mode === "COMMAND" || mode === "SEARCH") {
      if (e.key === "Escape") {
        e.preventDefault();
        setMode("NORMAL");
        setMessage("");
      } else if (e.key === "Enter") {
        e.preventDefault();
        const val = cmdInputEl.value;
        const currentMode = mode;
        setMode("NORMAL");
        if (currentMode === "COMMAND") {
          executeExCommand(val);
        } else {
          searchQuery = val;
          recomputeSearchMatches();
          renderEditor();
          jumpToSearchMatch(1);
        }
      }
      return;
    }

    if (mode === "INSERT") {
      if (e.key === "Escape" || (e.ctrlKey && e.key === "[")) {
        e.preventDefault();
        cursor.col = Math.max(0, cursor.col - 1);
        setMode("NORMAL");
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        insertTextAtCursor("\n");
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        insertTextAtCursor("  ");
        return;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        const buf = getBuf();
        pushUndo(buf);
        const line = buf.lines[cursor.row];
        if (cursor.col > 0) {
          buf.lines[cursor.row] =
            line.slice(0, cursor.col - 1) + line.slice(cursor.col);
          cursor.col -= 1;
        } else if (cursor.row > 0) {
          const prevLine = buf.lines[cursor.row - 1];
          cursor.col = prevLine.length;
          buf.lines[cursor.row - 1] = prevLine + line;
          buf.lines.splice(cursor.row, 1);
          cursor.row -= 1;
        }
        clampCursor();
        renderEditor();
        return;
      }
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        if (e.key === "ArrowLeft") cursor.col -= 1;
        if (e.key === "ArrowRight") cursor.col += 1;
        if (e.key === "ArrowUp") cursor.row -= 1;
        if (e.key === "ArrowDown") cursor.row += 1;
        clampCursor();
        renderEditor();
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        insertTextAtCursor(e.key);
      }
      return;
    }

    if (mode === "VISUAL" || mode === "V-LINE") {
      if (e.key === "Escape" || (e.ctrlKey && e.key === "[")) {
        e.preventDefault();
        setMode("NORMAL");
        return;
      }
      if (e.key === "y") {
        e.preventDefault();
        const buf = getBuf();
        const bounds = getVisualBounds();
        if (bounds) {
          const selectedLines = buf.lines.slice(
            bounds.start.row,
            bounds.end.row + 1,
          );
          register = { type: "line", content: selectedLines.join("\n") };
          if (navigator.clipboard) {
            navigator.clipboard.writeText(register.content).catch(() => {});
          }
          setMessage(`${selectedLines.length} lines yanked`);
        }
        setMode("NORMAL");
        return;
      }
      if (e.key === "d" || e.key === "x") {
        e.preventDefault();
        const buf = getBuf();
        const bounds = getVisualBounds();
        if (bounds) {
          pushUndo(buf);
          const count = bounds.end.row - bounds.start.row + 1;
          const removed = buf.lines.splice(bounds.start.row, count);
          register = { type: "line", content: removed.join("\n") };
          cursor.row = bounds.start.row;
          cursor.col = 0;
          setMessage(`${count} fewer lines`);
        }
        setMode("NORMAL");
        return;
      }
    }

    const buf = getBuf();

    if (pendingOperator === "r") {
      e.preventDefault();
      pendingOperator = "";
      if (e.key.length === 1) {
        pushUndo(buf);
        const line = buf.lines[cursor.row];
        if (line.length > 0) {
          buf.lines[cursor.row] =
            line.slice(0, cursor.col) + e.key + line.slice(cursor.col + 1);
        }
      }
      renderEditor();
      return;
    }

    if (pendingOperator === "g") {
      e.preventDefault();
      pendingOperator = "";
      if (e.key === "g") {
        cursor.row = 0;
        cursor.col = 0;
        clampCursor();
        renderEditor();
        scrollCursorIntoView();
      }
      return;
    }

    if (pendingOperator === "d") {
      e.preventDefault();
      pendingOperator = "";
      if (e.key === "d") {
        pushUndo(buf);
        const [deleted] = buf.lines.splice(cursor.row, 1);
        register = { type: "line", content: deleted || "" };
        if (!buf.lines.length) buf.lines = [""];
        clampCursor();
        renderEditor();
        setMessage("1 line deleted");
      }
      return;
    }

    if (pendingOperator === "y") {
      e.preventDefault();
      pendingOperator = "";
      if (e.key === "y") {
        register = { type: "line", content: buf.lines[cursor.row] };
        if (navigator.clipboard) {
          navigator.clipboard.writeText(register.content).catch(() => {});
        }
        setMessage("1 line yanked");
      }
      return;
    }

    if (e.ctrlKey) {
      const k = e.key.toLowerCase();
      if (k === "r") {
        e.preventDefault();
        if (buf.redoStack.length) {
          buf.undoStack.push({ lines: [...buf.lines], cursor: { ...cursor } });
          const nextState = buf.redoStack.pop();
          buf.lines = nextState.lines;
          cursor = nextState.cursor;
          clampCursor();
          renderEditor();
          setMessage("Redid 1 change");
        } else {
          setMessage("Already at newest change");
        }
        return;
      }
      if (k === "d") {
        e.preventDefault();
        cursor.row += 12;
        clampCursor();
        renderEditor();
        scrollCursorIntoView();
        return;
      }
      if (k === "u") {
        e.preventDefault();
        cursor.row -= 12;
        clampCursor();
        renderEditor();
        scrollCursorIntoView();
        return;
      }
    }

    switch (e.key) {
      case "h":
      case "ArrowLeft":
        e.preventDefault();
        cursor.col -= 1;
        break;
      case "l":
      case "ArrowRight":
        e.preventDefault();
        cursor.col += 1;
        break;
      case "j":
      case "ArrowDown":
        e.preventDefault();
        cursor.row += 1;
        break;
      case "k":
      case "ArrowUp":
        e.preventDefault();
        cursor.row -= 1;
        break;
      case "0":
      case "Home":
        e.preventDefault();
        cursor.col = 0;
        break;
      case "^":
        e.preventDefault();
        cursor.col = (buf.lines[cursor.row].match(/^\s*/) || [""])[0].length;
        break;
      case "$":
      case "End":
        e.preventDefault();
        cursor.col = Math.max(0, buf.lines[cursor.row].length - 1);
        break;
      case "w":
        e.preventDefault();
        moveWordForward();
        break;
      case "b":
        e.preventDefault();
        moveWordBackward();
        break;
      case "g":
        e.preventDefault();
        pendingOperator = "g";
        return;
      case "G":
        e.preventDefault();
        cursor.row = buf.lines.length - 1;
        break;
      case "i":
        e.preventDefault();
        setMode("INSERT");
        return;
      case "a":
        e.preventDefault();
        if (buf.lines[cursor.row].length > 0) {
          cursor.col += 1;
        }
        setMode("INSERT");
        return;
      case "I":
        e.preventDefault();
        cursor.col = (buf.lines[cursor.row].match(/^\s*/) || [""])[0].length;
        setMode("INSERT");
        return;
      case "A":
        e.preventDefault();
        cursor.col = buf.lines[cursor.row].length;
        setMode("INSERT");
        return;
      case "o":
        e.preventDefault();
        pushUndo(buf);
        buf.lines.splice(cursor.row + 1, 0, "");
        cursor.row += 1;
        cursor.col = 0;
        setMode("INSERT");
        return;
      case "O":
        e.preventDefault();
        pushUndo(buf);
        buf.lines.splice(cursor.row, 0, "");
        cursor.col = 0;
        setMode("INSERT");
        return;
      case "v":
        e.preventDefault();
        setMode("VISUAL");
        return;
      case "V":
        e.preventDefault();
        setMode("V-LINE");
        return;
      case "x":
      case "Delete":
        e.preventDefault();
        if (buf.lines[cursor.row].length > 0) {
          pushUndo(buf);
          const line = buf.lines[cursor.row];
          register = { type: "char", content: line[cursor.col] || "" };
          buf.lines[cursor.row] =
            line.slice(0, cursor.col) + line.slice(cursor.col + 1);
        }
        break;
      case "r":
        e.preventDefault();
        pendingOperator = "r";
        renderEditor();
        return;
      case "d":
        e.preventDefault();
        pendingOperator = "d";
        return;
      case "y":
        e.preventDefault();
        pendingOperator = "y";
        return;
      case "p":
        e.preventDefault();
        if (register.content !== "") {
          pushUndo(buf);
          if (register.type === "line") {
            const insertLines = register.content.split("\n");
            buf.lines.splice(cursor.row + 1, 0, ...insertLines);
            cursor.row += 1;
            cursor.col = 0;
          } else {
            const line = buf.lines[cursor.row];
            const pos = Math.min(line.length, cursor.col + 1);
            buf.lines[cursor.row] =
              line.slice(0, pos) + register.content + line.slice(pos);
            cursor.col = pos;
          }
        }
        break;
      case "P":
        e.preventDefault();
        if (register.content !== "") {
          pushUndo(buf);
          if (register.type === "line") {
            const insertLines = register.content.split("\n");
            buf.lines.splice(cursor.row, 0, ...insertLines);
            cursor.col = 0;
          } else {
            const line = buf.lines[cursor.row];
            buf.lines[cursor.row] =
              line.slice(0, cursor.col) +
              register.content +
              line.slice(cursor.col);
          }
        }
        break;
      case "J":
        e.preventDefault();
        if (cursor.row < buf.lines.length - 1) {
          pushUndo(buf);
          const currentLine = buf.lines[cursor.row];
          const nextLine = buf.lines[cursor.row + 1].trimStart();
          cursor.col = currentLine.length;
          buf.lines[cursor.row] = `${currentLine} ${nextLine}`;
          buf.lines.splice(cursor.row + 1, 1);
        }
        break;
      case "u":
        e.preventDefault();
        if (buf.undoStack.length) {
          buf.redoStack.push({ lines: [...buf.lines], cursor: { ...cursor } });
          const prev = buf.undoStack.pop();
          buf.lines = prev.lines;
          cursor = prev.cursor;
          if (!buf.undoStack.length) {
            buf.modified = false;
            rebuildTabBar();
          }
          setMessage("1 change; before undo");
        } else {
          setMessage("Already at oldest change");
        }
        break;
      case ":":
        e.preventDefault();
        setMode("COMMAND");
        return;
      case "/":
        e.preventDefault();
        setMode("SEARCH");
        return;
      case "n":
        e.preventDefault();
        jumpToSearchMatch(1);
        return;
      case "N":
        e.preventDefault();
        jumpToSearchMatch(-1);
        return;
      case "Escape":
        e.preventDefault();
        setMode("NORMAL");
        return;
      default:
        return;
    }

    clampCursor();
    renderEditor();
    scrollCursorIntoView();
  }

  editorEl.addEventListener("click", (e) => {
    const lineEl = e.target.closest(".vim-line");
    if (!lineEl || lineEl.dataset.row === undefined) return;
    const targetRow = parseInt(lineEl.dataset.row, 10);
    if (Number.isNaN(targetRow)) return;

    cursor.row = targetRow;
    if (e.target.dataset && e.target.dataset.col) {
      cursor.col = parseInt(e.target.dataset.col, 10);
    }
    clampCursor();
    renderEditor();
    if (mode === "INSERT") {
      hiddenInput.focus({ preventScroll: true });
    } else {
      workspaceEl.focus({ preventScroll: true });
    }
  });

  editorEl.addEventListener("dblclick", (e) => {
    if (e.target.closest("a")) return;
    setMode("INSERT");
  });

  tabsContainer.addEventListener("click", (e) => {
    const closeTarget = e.target.closest("[data-close-buf]");
    if (closeTarget) {
      e.stopPropagation();
      closeBuffer(closeTarget.getAttribute("data-close-buf"));
      return;
    }
    const tab = e.target.closest(".vim-tab");
    if (!tab) return;
    const bufName = tab.getAttribute("data-buf");
    if (bufName) {
      if (mode === "COMMAND" || mode === "SEARCH") setMode("NORMAL");
      switchBuffer(bufName);
      workspaceEl.focus({ preventScroll: true });
    }
  });

  if (newScratchBtn) {
    newScratchBtn.addEventListener("click", () => {
      createEphemeralBuffer("", [""], [], true);
    });
  }

  if (importMdBtn && mdFileInput) {
    importMdBtn.addEventListener("click", () => {
      mdFileInput.value = "";
      mdFileInput.click();
    });
    mdFileInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleImportedFile(file);
    });
  }

  let dragDepth = 0;
  workspaceEl.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth += 1;
    if (dropOverlayEl) dropOverlayEl.classList.add("is-visible");
  });
  workspaceEl.addEventListener("dragover", (e) => {
    e.preventDefault();
  });
  workspaceEl.addEventListener("dragleave", (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0 && dropOverlayEl) {
      dropOverlayEl.classList.remove("is-visible");
    }
  });
  workspaceEl.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    if (dropOverlayEl) dropOverlayEl.classList.remove("is-visible");
    const file =
      e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleImportedFile(file);
  });

  if (themeSelect) {
    themeSelect.addEventListener("change", (e) => {
      applyTheme(e.target.value);
      workspaceEl.focus({ preventScroll: true });
    });
  }

  document.querySelectorAll(".vim-quickbar button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.getAttribute("data-action");
      if (action === "esc") setMode("NORMAL");
      if (action === "insert") setMode("INSERT");
      if (action === "cmd") setMode("COMMAND");
      if (action === "new") createEphemeralBuffer("", [""], [], true);
      if (action === "import" && mdFileInput) {
        mdFileInput.value = "";
        mdFileInput.click();
      }
      if (action === "undo") {
        handleKeyDown(
          new KeyboardEvent("keydown", { key: "u", bubbles: true }),
        );
      }
      if (action === "help") switchBuffer("help.txt");
    });
  });

  hiddenInput.addEventListener("input", () => {
    if (mode === "INSERT" && hiddenInput.value) {
      insertTextAtCursor(hiddenInput.value);
      hiddenInput.value = "";
    }
  });

  document.addEventListener("keydown", handleKeyDown);

  // Boot Sequence
  initDynamicBuffers();
  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme && THEMES.includes(savedTheme)) {
      applyTheme(savedTheme);
    }
  } catch (_) {}

  rebuildTabBar();
  renderEditor();
  workspaceEl.focus({ preventScroll: true });

  // Pull live Markdown buffers directly from GitHub
  syncFromGitHub(false);
})();
