"use strict";
/*
 * app.js — wires the page together.
 *
 * The matching itself is kept in small pure functions (runMatches,
 * highlightSegments, buildSnippets) so the tests can exercise the real
 * logic in Node without a DOM. Everything DOM-shaped lives in init(),
 * which only runs in a browser.
 */

const MAX_MATCHES = 500; // enough to judge a pattern; stops runaway lists

/**
 * Run a pattern over text. Always ensures the g flag internally so we can
 * list every match, even if the user turned g off for their snippet.
 * Returns { matches, error } — never throws.
 * Each match: { text, index, groups: [...], named: {...}|null }
 */
function runMatches(pattern, flags, text) {
  if (!pattern) return { matches: [], error: null };
  let re;
  try {
    const effective = flags.includes("g") ? flags : flags + "g";
    re = new RegExp(pattern, effective);
  } catch (err) {
    return { matches: [], error: err.message };
  }
  const matches = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    matches.push({
      text: m[0],
      index: m.index,
      groups: m.slice(1),
      named: m.groups ? { ...m.groups } : null,
    });
    if (matches.length >= MAX_MATCHES) break;
    // Zero-width matches (e.g. ^, \b, a*) don't advance lastIndex on
    // their own — nudge it or this loop never ends.
    if (m[0].length === 0) re.lastIndex += 1;
  }
  return { matches, error: null, truncated: matches.length >= MAX_MATCHES };
}

/** Split text into plain/highlighted segments for rendering. */
function highlightSegments(text, matches) {
  const segments = [];
  let cursor = 0;
  matches.forEach((match, n) => {
    if (match.index > cursor) {
      segments.push({ text: text.slice(cursor, match.index), match: -1 });
    }
    segments.push({ text: match.text, match: n });
    cursor = match.index + match.text.length;
  });
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: -1 });
  return segments;
}

/** Apply a replacement string ($1, $& style) and report how many changed. */
function runReplace(pattern, flags, text, replacement) {
  if (!pattern) return { output: text, count: 0, error: null };
  try {
    const re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
    let count = 0;
    const output = text.replace(re, (...args) => {
      count += 1;
      // Rebuild what String.replace would do with $ patterns by letting
      // a throwaway replace on just this match handle the substitution.
      const matchText = args[0];
      const named = typeof args[args.length - 1] === "object" ? args[args.length - 1] : undefined;
      const groups = named ? args.slice(1, -3) : args.slice(1, -2);
      const offset = named ? args[args.length - 3] : args[args.length - 2];
      return substitute(replacement, matchText, groups, named, text, offset);
    });
    return { output, count, error: null };
  } catch (err) {
    return { output: text, count: 0, error: err.message };
  }
}

function substitute(template, matchText, groups, named, wholeText, offset) {
  return template.replace(/\$(\$|&|`|'|\d{1,2}|<[^>]+>)/g, (whole, ref) => {
    if (ref === "$") return "$";
    if (ref === "&") return matchText;
    if (ref === "`") return wholeText.slice(0, offset);
    if (ref === "'") return wholeText.slice(offset + matchText.length);
    if (ref.startsWith("<")) {
      const name = ref.slice(1, -1);
      return named && named[name] !== undefined ? named[name] : whole;
    }
    const n = Number(ref);
    if (n >= 1 && n <= groups.length) return groups[n - 1] ?? "";
    // $12 with only 2 groups means group 1 + "2", like native replace.
    if (ref.length === 2) {
      const first = Number(ref[0]);
      if (first >= 1 && first <= groups.length) return (groups[first - 1] ?? "") + ref[1];
    }
    return whole;
  });
}

function escapeForJsString(s) {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

function escapeForPythonString(s) {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Copy-ready snippets for the current pattern. */
function buildSnippets(pattern, flags) {
  const pyFlagMap = { i: "re.IGNORECASE", m: "re.MULTILINE", s: "re.DOTALL", x: "re.VERBOSE" };
  const pyFlags = [...flags].filter((f) => pyFlagMap[f]).map((f) => pyFlagMap[f]);
  const pyFlagArg = pyFlags.length ? `, ${pyFlags.join(" | ")}` : "";
  return {
    javascript: `const re = /${pattern}/${flags};\nconst matches = [...text.matchAll(re)];`,
    python: `import re\n\npattern = re.compile(r"${escapeForPythonString(pattern)}"${pyFlagArg})\nmatches = pattern.findall(text)`,
  };
}

/* ------------------------------------------------------------------ */
/* Browser-only wiring below this line.                                */
/* ------------------------------------------------------------------ */

function init() {
  const { explainPattern } = window.RegexPeekExplain;
  const { PATTERN_LIBRARY } = window.RegexPeekLibrary;
  const $ = (id) => document.getElementById(id);

  const patternInput = $("pattern");
  const sampleInput = $("sample");
  const replaceInput = $("replace");
  const flagButtons = [...document.querySelectorAll("[data-flag]")];

  const state = { flags: new Set(["g", "i"]) };

  function currentFlags() {
    return [...state.flags].join("");
  }

  function esc(s) {
    return s.replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function renderExplanation(pattern) {
    const box = $("explanation");
    if (!pattern) {
      box.innerHTML = '<p class="empty-note">Start typing a pattern and each piece gets explained here, in plain English.</p>';
      return;
    }
    const rows = explainPattern(pattern);
    box.innerHTML = rows.map((row) =>
      `<div class="explain-row"><code>${esc(row.token)}</code><span>${esc(row.meaning)}</span></div>`
    ).join("");
  }

  function renderMatches(pattern, flags, text, result) {
    const countEl = $("match-count");
    const highlightEl = $("highlight");
    const listEl = $("match-list");

    if (result.error) {
      countEl.textContent = "Pattern error";
      highlightEl.innerHTML = `<span class="error-text">${esc(result.error)}</span>`;
      listEl.innerHTML = '<p class="empty-note">Fix the pattern above and matches will show up here.</p>';
      return;
    }
    if (!pattern) {
      countEl.textContent = "No pattern yet";
      highlightEl.textContent = text || "Your sample text will appear here with matches lit up.";
      listEl.innerHTML = '<p class="empty-note">Matches and their capture groups will be listed here.</p>';
      return;
    }
    const { matches } = result;
    countEl.textContent = matches.length === 0
      ? "No matches"
      : `${matches.length} match${matches.length === 1 ? "" : "es"}${result.truncated ? " (showing first 500)" : ""}`;

    highlightEl.innerHTML = highlightSegments(text, matches).map((seg) =>
      seg.match === -1
        ? esc(seg.text)
        : `<mark class="hit hit-${seg.match % 4}" title="Match ${seg.match + 1}">${esc(seg.text) || "␣"}</mark>`
    ).join("") || '<span class="empty-note">Sample text is empty.</span>';

    if (matches.length === 0) {
      listEl.innerHTML = '<p class="empty-note">Nothing matched. Check the explanation on the left — usually one piece is stricter than you meant.</p>';
      return;
    }
    listEl.innerHTML = matches.slice(0, 100).map((match, n) => {
      const groupBits = match.groups.map((g, gi) => {
        const name = match.named
          ? Object.keys(match.named).find((k) => match.named[k] === g)
          : null;
        const label = name ? `$${gi + 1} · ${name}` : `$${gi + 1}`;
        return `<span class="group-chip"><b>${esc(label)}</b> ${g === undefined ? "<i>did not take part</i>" : esc(JSON.stringify(g))}</span>`;
      }).join("");
      return `<div class="match-row">
        <span class="match-num">${n + 1}</span>
        <code class="match-text">${esc(match.text) || "(empty match)"}</code>
        <span class="match-at">at ${match.index}</span>
        ${groupBits ? `<span class="match-groups">${groupBits}</span>` : ""}
      </div>`;
    }).join("") + (matches.length > 100
      ? `<p class="empty-note">…and ${matches.length - 100} more (list capped at 100).</p>` : "");
  }

  function renderReplace(pattern, flags, text) {
    const out = $("replace-output");
    const meta = $("replace-meta");
    const replacement = replaceInput.value;
    if (!pattern) {
      out.textContent = text;
      meta.textContent = "Type a pattern first.";
      return;
    }
    const result = runReplace(pattern, flags, text, replacement);
    if (result.error) {
      out.innerHTML = `<span class="error-text">${esc(result.error)}</span>`;
      meta.textContent = "";
      return;
    }
    out.textContent = result.output;
    meta.textContent = result.count === 0
      ? "Nothing to replace — no matches."
      : `${result.count} replacement${result.count === 1 ? "" : "s"} made. Use $1, $2… for capture groups, $& for the whole match.`;
  }

  function renderSnippets(pattern, flags) {
    const snippets = buildSnippets(pattern || "your-pattern", flags);
    $("snippet-js").textContent = snippets.javascript;
    $("snippet-py").textContent = snippets.python;
    $("pattern-preview").textContent = pattern ? `/${pattern}/${flags}` : "/…/";
  }

  function syncHash(pattern, flags, text, replacement) {
    // Shareable link: state rides in the URL hash, nothing leaves the tab.
    const payload = btoa(unescape(encodeURIComponent(
      JSON.stringify({ p: pattern, f: flags, t: text, r: replacement })
    )));
    history.replaceState(null, "", `#${payload}`);
  }

  function update() {
    const pattern = patternInput.value;
    const flags = currentFlags();
    const text = sampleInput.value;
    flagButtons.forEach((btn) => {
      const on = state.flags.has(btn.dataset.flag);
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    const result = runMatches(pattern, flags, text);
    patternInput.classList.toggle("invalid", Boolean(result.error));
    renderExplanation(pattern);
    renderMatches(pattern, flags, text, result);
    renderReplace(pattern, flags, text);
    renderSnippets(pattern, flags);
    syncHash(pattern, flags, text, replaceInput.value);
  }

  flagButtons.forEach((btn) => btn.addEventListener("click", () => {
    const flag = btn.dataset.flag;
    if (state.flags.has(flag)) state.flags.delete(flag);
    else state.flags.add(flag);
    update();
  }));

  [patternInput, sampleInput, replaceInput].forEach((el) =>
    el.addEventListener("input", update));

  // Pattern library
  const libraryEl = $("library");
  libraryEl.innerHTML = PATTERN_LIBRARY.map((item) => `
    <button type="button" class="lib-card" data-lib="${item.id}">
      <span class="lib-name">${esc(item.name)}</span>
      <code class="lib-pattern">/${esc(item.pattern)}/${esc(item.flags)}</code>
      <span class="lib-note">${esc(item.note)}</span>
    </button>`).join("");
  libraryEl.addEventListener("click", (event) => {
    const card = event.target.closest("[data-lib]");
    if (!card) return;
    const item = PATTERN_LIBRARY.find((entry) => entry.id === card.dataset.lib);
    if (!item) return;
    patternInput.value = item.pattern;
    sampleInput.value = item.sample;
    replaceInput.value = item.replace || "";
    state.flags = new Set([...item.flags]);
    update();
    document.getElementById("tool").scrollIntoView({ behavior: "smooth", block: "start" });
    patternInput.focus();
  });

  // Copy buttons
  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = $(btn.dataset.copy);
      const text = btn.dataset.copy === "share-link"
        ? location.href
        : target.textContent;
      try {
        await navigator.clipboard.writeText(text);
        const original = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => { btn.textContent = original; }, 1400);
      } catch {
        btn.textContent = "Copy failed — select it manually";
        setTimeout(() => { btn.textContent = "Copy"; }, 2000);
      }
    });
  });

  $("clear-btn").addEventListener("click", () => {
    patternInput.value = "";
    replaceInput.value = "";
    update();
    patternInput.focus();
  });

  // Restore shared state from the hash, else start with the email example
  // so the first paint already shows the tool doing its job.
  let restored = false;
  if (location.hash.length > 1) {
    try {
      const data = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(1)))));
      patternInput.value = data.p || "";
      sampleInput.value = data.t || "";
      replaceInput.value = data.r || "";
      state.flags = new Set([...(data.f || "g")]);
      restored = true;
    } catch { /* a mangled hash just means we start fresh */ }
  }
  if (!restored) {
    const starter = PATTERN_LIBRARY[0];
    patternInput.value = starter.pattern;
    sampleInput.value = starter.sample;
    state.flags = new Set([...starter.flags]);
  }
  update();
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", init);
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { runMatches, highlightSegments, runReplace, buildSnippets, MAX_MATCHES };
}
