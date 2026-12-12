"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");

const { explainPattern } = require("../js/explain.js");
const { runMatches, highlightSegments, runReplace, buildSnippets } = require("../js/app.js");
const { PATTERN_LIBRARY } = require("../js/library.js");

const meanings = (pattern) => explainPattern(pattern).map((r) => `${r.token} :: ${r.meaning}`);

test("explains anchors, escapes and quantifiers together", () => {
  const rows = meanings("^\\d{2,4}$");
  assert.match(rows[0], /start of the string/);
  assert.match(rows[1], /a digit.*between 2 and 4 times/);
  assert.match(rows[2], /end of the string/);
});

test("explains a character class with a range", () => {
  const rows = meanings("[a-z0-9_]+");
  assert.equal(rows.length, 1);
  assert.match(rows[0], /anything from "a" to "z"/);
  assert.match(rows[0], /one or more times/);
});

test("explains a negated class", () => {
  assert.match(meanings("[^0-9]")[0], /except/);
});

test("quantifier binds to the last literal character only", () => {
  const rows = meanings("abc+");
  assert.match(rows[0], /the exact text "ab"/);
  assert.match(rows[1], /the character "c".*one or more/);
});

test("explains named groups, lookahead and backreferences", () => {
  const rows = meanings("(?<year>\\d{4})-(?=\\d)");
  assert.match(rows[0], /named "year"/);
  assert.ok(rows.some((r) => r.includes("lookahead")));
  assert.match(meanings("\\b(\\w+)\\s+\\1\\b").at(-2), /backreference/);
});

test("lazy quantifiers are called out", () => {
  assert.match(meanings("<.+?>")[1], /as few as possible \(lazy\)/);
});

test("unfinished patterns explain instead of throwing", () => {
  assert.match(meanings("[abc")[0], /unfinished character class/);
  assert.match(meanings("abc\\").at(-1), /unfinished/);
  assert.deepEqual(explainPattern(""), []);
});

test("runMatches finds matches with groups and positions", () => {
  const { matches, error } = runMatches("(\\d{4})-(\\d{2})", "g", "on 2026-12 and 2027-01");
  assert.equal(error, null);
  assert.equal(matches.length, 2);
  assert.deepEqual(matches[0].groups, ["2026", "12"]);
  assert.equal(matches[0].index, 3);
});

test("runMatches reports a bad pattern instead of throwing", () => {
  const { matches, error } = runMatches("([", "g", "text");
  assert.equal(matches.length, 0);
  assert.ok(error);
});

test("zero-width matches terminate", () => {
  const { matches } = runMatches("\\b", "g", "hi there");
  assert.equal(matches.length, 4);
});

test("highlightSegments rebuilds the original text", () => {
  const text = "a1 b22 c333";
  const { matches } = runMatches("\\d+", "g", text);
  const rebuilt = highlightSegments(text, matches).map((s) => s.text).join("");
  assert.equal(rebuilt, text);
});

test("runReplace handles $1 reordering and counts", () => {
  const result = runReplace("(\\d{4})-(\\d{2})-(\\d{2})", "g", "2026-12-12", "$3/$2/$1");
  assert.equal(result.output, "12/12/2026");
  assert.equal(result.count, 1);
});

test("runReplace handles named groups and $$", () => {
  const named = runReplace("(?<y>\\d{4})", "g", "year 2026", "[$<y>]");
  assert.equal(named.output, "year [2026]");
  const dollar = runReplace("\\d+", "g", "cost 42", "$$$&");
  assert.equal(dollar.output, "cost $42");
});

test("snippets map flags to Python", () => {
  const { javascript, python } = buildSnippets("\\d+", "gi");
  assert.match(javascript, /\/\\d\+\/gi/);
  assert.match(python, /re\.IGNORECASE/);
  assert.match(python, /r"\\\\d\+"/);
});

test("every library pattern compiles and matches its own sample", () => {
  assert.ok(PATTERN_LIBRARY.length >= 10);
  for (const item of PATTERN_LIBRARY) {
    const { matches, error } = runMatches(item.pattern, item.flags, item.sample);
    assert.equal(error, null, `${item.id} should compile`);
    assert.ok(matches.length > 0, `${item.id} should match something in its sample`);
  }
});
