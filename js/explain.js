"use strict";
/*
 * explain.js — turns a regex pattern into plain-English pieces.
 *
 * This is a small hand-written scanner, not a full regex parser. It walks
 * the pattern left to right and describes each token it recognises:
 * anchors, escapes, character classes, groups, alternation, quantifiers.
 * Anything it doesn't understand is described literally instead of
 * throwing, because the whole point is to help while you type — a pattern
 * that's half-finished should still explain the half that exists.
 *
 * Works in the browser (window.RegexPeekExplain) and in Node for tests.
 */

const ESCAPE_WORDS = {
  d: "a digit (0–9)",
  D: "any character that is not a digit",
  w: "a word character (letter, digit or underscore)",
  W: "any character that is not a word character",
  s: "a whitespace character (space, tab, newline…)",
  S: "any character that is not whitespace",
  b: "a word boundary (where a word starts or ends)",
  B: "a position that is not a word boundary",
  n: "a newline",
  r: "a carriage return",
  t: "a tab",
  f: "a form feed",
  v: "a vertical tab",
  "0": "a null character",
};

function describeClassBody(body) {
  // body is the inside of [...] without the brackets.
  const parts = [];
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === "\\" && i + 1 < body.length) {
      const next = body[i + 1];
      parts.push(ESCAPE_WORDS[next] || `the character "${next}"`);
      i += 2;
      continue;
    }
    if (body[i + 1] === "-" && i + 2 < body.length && body[i + 2] !== "]") {
      parts.push(`anything from "${ch}" to "${body[i + 2]}"`);
      i += 3;
      continue;
    }
    parts.push(`"${ch}"`);
    i += 1;
  }
  return parts.join(", or ");
}

function quantifierWords(q) {
  // q like "*", "+", "?", "{2}", "{2,}", "{2,5}", optionally lazy "…?"
  let lazy = false;
  if (q.length > 1 && q.endsWith("?") && !q.startsWith("?")) {
    lazy = true;
    q = q.slice(0, -1);
  }
  let base;
  if (q === "*") base = "zero or more times";
  else if (q === "+") base = "one or more times";
  else if (q === "?") base = "zero or one time (optional)";
  else {
    const m = q.match(/^\{(\d+)(?:,(\d*))?\}$/);
    if (!m) return `repeated ${q}`;
    if (m[2] === undefined) base = `exactly ${m[1]} time${m[1] === "1" ? "" : "s"}`;
    else if (m[2] === "") base = `at least ${m[1]} times`;
    else base = `between ${m[1]} and ${m[2]} times`;
  }
  return lazy ? `${base}, as few as possible (lazy)` : base;
}

/**
 * Explain a pattern as a list of { token, meaning } rows.
 * Never throws; unfinished input gets a best-effort description.
 */
function explainPattern(pattern) {
  const rows = [];
  let groupNumber = 0;
  let i = 0;

  const push = (token, meaning) => rows.push({ token, meaning });

  while (i < pattern.length) {
    const ch = pattern[i];
    const rest = pattern.slice(i);

    // Quantifiers attach to the previous row when there is one.
    const qm = rest.match(/^(\*|\+|\?|\{\d+(?:,\d*)?\})\??/);
    if (qm && rows.length > 0 && rows[rows.length - 1].quantifiable) {
      const last = rows[rows.length - 1];
      last.token += qm[0];
      last.meaning = `${last.meaning}, repeated ${quantifierWords(qm[0])}`;
      last.quantifiable = false;
      i += qm[0].length;
      continue;
    }

    if (ch === "^") { push("^", "the start of the string (or of a line, with the m flag)"); i += 1; continue; }
    if (ch === "$") { push("$", "the end of the string (or of a line, with the m flag)"); i += 1; continue; }
    if (ch === ".") { push(".", "any single character (except a newline, unless the s flag is on)"); rows[rows.length - 1].quantifiable = true; i += 1; continue; }
    if (ch === "|") { push("|", "or — try the left side first, then the right"); i += 1; continue; }

    if (ch === "\\") {
      const next = pattern[i + 1];
      if (next === undefined) { push("\\", "a trailing backslash — the pattern is unfinished"); i += 1; continue; }
      if (/[1-9]/.test(next)) {
        push(`\\${next}`, `the same text that group ${next} captured (backreference)`);
        rows[rows.length - 1].quantifiable = true;
        i += 2; continue;
      }
      if (next === "k" && pattern[i + 2] === "<") {
        const end = pattern.indexOf(">", i + 3);
        if (end !== -1) {
          push(pattern.slice(i, end + 1), `the same text the group named "${pattern.slice(i + 3, end)}" captured`);
          rows[rows.length - 1].quantifiable = true;
          i = end + 1; continue;
        }
      }
      if (next === "p" || next === "P") {
        const m = rest.match(/^\\[pP]\{([^}]+)\}/);
        if (m) {
          push(m[0], next === "p"
            ? `a character with the Unicode property ${m[1]}`
            : `a character without the Unicode property ${m[1]}`);
          rows[rows.length - 1].quantifiable = true;
          i += m[0].length; continue;
        }
      }
      if (next === "x" || next === "u") {
        const m = rest.match(/^\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4})/);
        if (m) {
          push(m[0], `the character ${m[0]} (hex escape)`);
          rows[rows.length - 1].quantifiable = true;
          i += m[0].length; continue;
        }
      }
      const word = ESCAPE_WORDS[next];
      push(`\\${next}`, word || `the literal character "${next}"`);
      // \b and \B are positions, not characters — a quantifier after them
      // is a syntax error in JS, so don't offer to attach one.
      rows[rows.length - 1].quantifiable = next !== "b" && next !== "B";
      i += 2; continue;
    }

    if (ch === "[") {
      // Find the closing bracket, honouring \] and a literal ] first.
      let j = i + 1;
      if (pattern[j] === "^") j += 1;
      if (pattern[j] === "]") j += 1;
      while (j < pattern.length && pattern[j] !== "]") {
        if (pattern[j] === "\\") j += 1;
        j += 1;
      }
      if (j >= pattern.length) {
        push(rest, "an unfinished character class — missing the closing ]");
        break;
      }
      const token = pattern.slice(i, j + 1);
      const negated = pattern[i + 1] === "^";
      const body = pattern.slice(i + (negated ? 2 : 1), j);
      push(token, negated
        ? `any one character except: ${describeClassBody(body)}`
        : `any one character from: ${describeClassBody(body)}`);
      rows[rows.length - 1].quantifiable = true;
      i = j + 1; continue;
    }

    if (ch === "(") {
      const groupKinds = [
        [/^\(\?:/, "start of a non-capturing group — groups things together without saving the match"],
        [/^\(\?=/, "start of a lookahead — what follows must come next, but isn't part of the match"],
        [/^\(\?!/, "start of a negative lookahead — what follows must NOT come next"],
        [/^\(\?<=/, "start of a lookbehind — what follows must come just before the match"],
        [/^\(\?<!/, "start of a negative lookbehind — what follows must NOT come just before"],
      ];
      let matched = false;
      for (const [re, meaning] of groupKinds) {
        const m = rest.match(re);
        if (m) { push(m[0], meaning); i += m[0].length; matched = true; break; }
      }
      if (matched) continue;
      const named = rest.match(/^\(\?<([A-Za-z_$][\w$]*)>/);
      if (named) {
        groupNumber += 1;
        push(named[0], `start of capture group ${groupNumber}, named "${named[1]}" — whatever matches inside is saved`);
        i += named[0].length; continue;
      }
      groupNumber += 1;
      push("(", `start of capture group ${groupNumber} — whatever matches inside is saved`);
      i += 1; continue;
    }

    if (ch === ")") {
      push(")", "end of the group");
      rows[rows.length - 1].quantifiable = true;
      i += 1; continue;
    }

    // Plain literal run: gather until the next special character so the
    // explanation reads "the text "abc"" instead of three separate rows.
    let j = i;
    while (j < pattern.length && !"\\^$.|?*+()[]{}".includes(pattern[j])) j += 1;
    if (j === i) j = i + 1; // a lone special char like "{" or "]"
    // A quantifier after a literal run binds to its last character only
    // ("abc+" means ab, then c one-or-more) — split that character out
    // so the quantifier attaches to the right row.
    if (j - i > 1 && j < pattern.length && "*+?{".includes(pattern[j])) j -= 1;
    const literal = pattern.slice(i, j);
    push(literal, literal.length === 1
      ? `the character "${literal}"`
      : `the exact text "${literal}"`);
    rows[rows.length - 1].quantifiable = literal.length === 1;
    i = j;
  }

  for (const row of rows) delete row.quantifiable;
  return rows;
}

const api = { explainPattern, quantifierWords, describeClassBody };
if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof window !== "undefined") window.RegexPeekExplain = api;
