# gulp-feather

[![version](https://img.shields.io/npm/v/gulp-feather?color=brightgreen&label=version)](https://www.npmjs.com/package/gulp-feather)
![Test Package](https://github.com/oToToT/gulp-feather/workflows/CI/badge.svg)

Render [Feather](https://feathericons.com) icons into your HTML at build time, so pages show icons without running `feather.replace()` in the browser.

Every element with a `data-feather` attribute is replaced with the SVG for that icon. The rest of the file is left exactly as it was, byte for byte.

## Install

Requires Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`.

```bash
npm install --save-dev gulp-feather
```

## Usage

`gulpfile.js`

```javascript
const { src, dest } = require('gulp');
const featherify = require('gulp-feather');

function html() {
  return src('src/**/*.html')
    .pipe(featherify())
    .pipe(dest('dist'));
}

exports.default = html;
```

Or, as an ES module in `gulpfile.mjs`:

```javascript
import gulp from 'gulp';
import featherify from 'gulp-feather';

export default function html() {
  return gulp.src('src/**/*.html')
    .pipe(featherify())
    .pipe(gulp.dest('dist'));
}
```

`src/index.html`

```html
<a href="/"><i data-feather="home"></i> Home</a>
```

`dist/index.html`

```html
<a href="/"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-home"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg> Home</a>
```

## API

### `featherify([attrs])`

Returns a stream to use with `.pipe()`.

| Name | Type | Description |
| ---- | ---- | ----------- |
| `attrs` (optional) | Object | Attributes to set on every `<svg>`. Values can be strings, numbers or booleans, and are escaped for you. `null` and `undefined` values are ignored. |

Each `<svg>` gets its attributes from three places. When an attribute is set in more than one, the later one wins:

1. The icon's defaults, such as `width="24"` and `stroke-width="2"`.
2. The `attrs` passed to `featherify()`.
3. The placeholder element's own attributes (except `data-feather`).

Class names from all three are combined, without duplicates.

```javascript
featherify({ class: 'icon', 'stroke-width': 1.5 })
```

```html
<i data-feather="circle" id="status" class="big" stroke-width="1"></i>
```

becomes

```html
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" class="feather feather-circle icon big" id="status"><circle cx="12" cy="12" r="10"></circle></svg>
```

## Placeholders

- Any element with a `data-feather` attribute is a placeholder. `<i>` is the usual choice. The value is the icon's name, as listed on [feathericons.com](https://feathericons.com).
- The whole element is replaced, including anything inside it.
- If a placeholder has no end tag, for example `<i data-feather="menu"/>` (HTML has no self-closing `<i>`), only the tag itself is replaced. Text after it is kept.
- Placeholders inside `<template>` and `<noscript>` are rendered. Text that only looks like a placeholder inside `<script>`, `<style>`, `<textarea>` or a comment is left alone.
- A placeholder with an unknown icon name is left unchanged, and a warning gives the file, line and column.

## Files

- Full pages and partials both work. Nothing such as `<html>` or `<body>` is added.
- Files in any ASCII-compatible encoding (UTF-8, Windows-1252, Shift_JIS, Big5 and so on) are copied through unchanged, including line endings and any byte order mark.
- Streamed files (`src(glob, { buffer: false })`) are supported. Each file is read completely before it is written, because a placeholder can be anywhere in it.

## TypeScript

Type definitions are included.

```typescript
import featherify = require('gulp-feather');
// or, with esModuleInterop:
import featherify from 'gulp-feather';
```

## Changelog

See [CHANGELOG.md](CHANGELOG.md), which lists the breaking changes in each release.

## Development

Commit `package-lock.json` to keep local and CI installs reproducible. npm excludes
this lockfile from the published package; consumers resolve dependencies using
the ranges in `package.json`.

```bash
npm ci
npm run linter
npm test
```

Tests use Node.js's built-in test runner, and `npm test` fails if coverage of `index.js` drops below 100%.

## License

[MIT](https://github.com/oToToT/gulp-feather/blob/main/LICENSE) © [oToToT](https://github.com/oToToT)
