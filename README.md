# regexpeek

A regex tester that explains your pattern in plain English while you type.

![License: MIT](https://img.shields.io/badge/license-MIT-f5b942.svg)
![No build step](https://img.shields.io/badge/build-none-17130e.svg)
![Dependencies: zero](https://img.shields.io/badge/dependencies-zero-17130e.svg)

I kept writing patterns that matched the wrong thing, and every tester I
tried only showed me the matches — never what the pattern actually meant.
So I built the one I wanted: type a pattern, and next to the highlighted
matches you get a line-by-line reading of it.

```
^\d{4}-\d{2}-\d{2}$

^            the start of the string (or of a line, with the m flag)
\d{4}        a digit (0–9), repeated exactly 4 times
-            the character "-"
\d{2}        a digit (0–9), repeated exactly 2 times
-            the character "-"
\d{2}        a digit (0–9), repeated exactly 2 times
$            the end of the string (or of a line, with the m flag)
```

That reading is how you catch the classic mistakes: the `+` that only
binds to the last letter, the unescaped dot matching any character, the
class that's stricter than you thought.

## What it does

- **Plain-English explainer** — anchors, escapes, character classes,
  groups (capturing, named, non-capturing), lookarounds, backreferences,
  quantifiers including lazy ones, alternation. Half-finished patterns
  explain the half that exists instead of erroring at you.
- **Live highlighting** — matches lit up in your sample text, in four
  rotating colours so neighbouring matches stay distinct.
- **Capture-group breakdown** — every match listed with its position and
  what each group (named or numbered) actually captured.
- **Replace preview** — type a replacement with `$1`, `$&`, `$<name>`
  and see the result and replacement count before you commit to it.
- **Pattern library** — 12 starter patterns (email, URL, Indian mobile,
  hex colour, ISO date, 24h time, IPv4, slug, hashtag, strong password,
  repeated words, space collapsing), each with sample text that includes
  near-misses so you can see where it stops matching.
- **Copy-ready snippets** — the current pattern as JavaScript and as
  Python (flags mapped for you).
- **Share links** — pattern, flags, sample and replacement ride in the
  URL hash. Nothing is sent to a server; there is no server.
- **Cheat sheet** — the pieces that cover most real patterns, on the page.

## Run it

No build step, no dependencies. Clone and open:

```bash
git clone https://github.com/codewithkrrish/regexpeek.git
cd regexpeek
# then just open index.html in your browser, or serve it:
npx serve .
```

Or use the hosted copy if one is linked from the repo description.

## Tests

The matching engine and the explainer are plain modules, tested with
Node's built-in runner:

```bash
node --test "tests/*.test.js"
```

15 tests: explainer coverage (classes, groups, lazy quantifiers,
unfinished input), matching edge cases (zero-width matches, bad
patterns), replace substitution, snippet generation, and a check that
every library pattern compiles and matches its own sample.

## Project structure

```
index.html          the page
css/style.css       warm paper + ink + amber, mono-forward
js/explain.js       pattern → plain-English rows (pure, tested)
js/library.js       the 12 starter patterns with samples
js/app.js           matching/replace/snippet logic + page wiring
tests/              node:test suite
```

## Honest limitations

- The explainer is a friendly scanner, not a full regex parser. It
  describes each piece locally, so it won't warn you about interactions
  like greedy backtracking or alternation order. The highlights are the
  ground truth; the explanation is for spotting the piece you typed
  differently from what you meant.
- Matching uses your browser's JavaScript regex engine. Most patterns
  port cleanly to Python/Java, but lookbehind needs a modern browser,
  and a few constructs (possessive quantifiers, atomic groups) don't
  exist in JS at all.
- A catastrophic pattern like `(a+)+$` on a near-miss string can still
  freeze the tab — no in-page tester can interrupt a single regex run.
  Test nasty patterns against short samples first.

## License

MIT — see [LICENSE](LICENSE).

Built by [Krrish](https://github.com/codewithkrrish). More of my tools
live on my profile; issues and pattern suggestions are welcome.
