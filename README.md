# Arithmajig

An arithmetic bubble shooter for the browser. Fire operator shots such as +3 or ×2 at numbered bubbles to change their values; three or more equal bubbles touching pop, and anything left hanging drops.

- **Arcade:** endless levels with a score goal, combos and unlockable backgrounds. Choose which operators are in play in Options.
- **Puzzles:** 30 handmade boards in three groups (+ −, then ×, then ÷), each with a par of 1 to 4 shots and 1 to 3 stars.

## Running it

It is plain HTML, CSS and JavaScript with no dependencies. Serve the folder with any static server, for example:

```
npx serve .
```

## Publishing

`.github/workflows/pages.yml` copies the playable files (`index.html`, the scripts and `assets/`) into `_site` and deploys it to GitHub Pages on every push to `main`. In the repository settings, set **Pages → Source** to **GitHub Actions**.

## Puzzle tools

- `node tools/solve-puzzles.js puzzles.js [id]` checks every puzzle's par and aiming room. Set `NOBANK=1` to forbid wall bounces.
- `GROUP=A SHOTS=3 COUNT=10 node tools/gen-puzzles.js` generates candidate puzzles with a planted solution.

Background art was generated with OpenArt.
