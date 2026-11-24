# Changelog

## 0.3.0

A rewrite. Earlier versions loaded each file into [jsdom](https://github.com/jsdom/jsdom) and wrote the whole document back out. This version changes only the placeholders and copies every other byte unchanged.

### Breaking changes

- **Output is no longer reformatted.** Earlier versions moved whitespace, rewrote tags such as `<br/>` as `<br>`, and added missing end tags such as `</p>`. The first build after upgrading will differ in those places.
- **Partials are no longer wrapped** in `<html><head></head><body>…</body></html>`.
- **A placeholder without an end tag keeps the text after it.** For `<a><i data-feather="menu"/> Menu</a>`, earlier versions removed " Menu" along with the placeholder.
- **Placeholders inside `<template>` are rendered.** Earlier versions left them unchanged.
- **`attrs` is checked.** An invalid value makes `featherify()` throw a `PluginError`.
- **Deep imports such as `require('gulp-feather/index.js')` no longer work.** Use `require('gulp-feather')`.

### Added

- Streamed files (`src(glob, { buffer: false })`). Earlier versions emitted an error.
- Files in any ASCII-compatible encoding, such as Shift_JIS or Big5, are copied through unchanged.
- Warnings about unknown icons give the file, line and column.
- TypeScript type definitions.

### Fixed

- When the new HTML was shorter than the original, the end of the original was left in the file.

### Changed

- jsdom and through2 are replaced by [parse5](https://github.com/inikulin/parse5), which cuts the runtime dependencies from about 45 packages to 7.

## 0.2.0

Not published to npm.

### Breaking changes

- Requires Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`.
