# CLAUDE.md

## Commands

- `npm run build` generates loadable Chrome and Firefox packages plus ZIP archives.
- `npm test` rebuilds the packages and runs all Node tests.
- The project requires Node.js 20 or newer and intentionally has no npm dependencies.

## Architecture

- Keep browser-independent formatting and selection behavior in `src/core.js`.
- Keep browser API orchestration in `src/background.js`; Chrome uses an offscreen document, while Firefox writes from its background document.
- Edit source manifests under `manifests/`. Never edit `dist/` or `artifacts/` directly because the build recreates them.
- Chrome and Firefox packages must request no host permissions and must not add network requests or content scripts for the copy workflow.
- Preserve the clipboard contract: visual tab order, one escaped Markdown link per line, duplicates retained, and no trailing newline.
