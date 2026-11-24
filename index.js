'use strict';

const path = require('node:path');
const { Readable, Transform } = require('node:stream');
const { icons } = require('feather-icons');
const { parse } = require('parse5');
const PluginError = require('plugin-error');

const PLUGIN_NAME = 'gulp-feather';

// Cheap check that lets files without placeholders skip parsing entirely.
const MARKER = /data-feather/i;
// HTML's "ASCII whitespace", which is what separates class names.
const ASCII_WHITESPACE = /[\t\n\f\r ]+/;
const ATTRIBUTE_NAME = /^[A-Za-z_:][\w:.-]*$/;
// What follows an attribute's name in the source: nothing, or `=` and a
// double-quoted, single-quoted or unquoted value.
const ATTRIBUTE_VALUE = /^[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^]*))$/;

/**
 * Escape an option value for a double-quoted attribute. Non-ASCII characters
 * become character references, so the result is valid in any ASCII-compatible
 * encoding.
 */
function escapeOptionValue(value) {
  return String(value).replace(/[&"<>]|[^\x20-\x7e]/gu, (char) => {
    switch (char) {
      case '&': return '&amp;';
      case '"': return '&quot;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      default: return `&#x${char.codePointAt(0).toString(16)};`;
    }
  });
}

/** Validate the plugin's `attrs` and turn them into escaped `[name, value]` pairs. */
function normalizeOptions(attrs) {
  if (attrs === undefined) {
    return [];
  }
  if (attrs === null || typeof attrs !== 'object' || Array.isArray(attrs)) {
    throw new PluginError(PLUGIN_NAME, '`attrs` must be an object.');
  }

  const options = [];
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (!ATTRIBUTE_NAME.test(name)) {
      throw new PluginError(PLUGIN_NAME, `${JSON.stringify(name)} is not a valid attribute name.`);
    }
    if (!['string', 'number', 'boolean'].includes(typeof value)) {
      throw new PluginError(PLUGIN_NAME, `The value of the ${JSON.stringify(name)} attribute must be a string, number or boolean.`);
    }
    options.push([name, escapeOptionValue(value)]);
  }
  return options;
}

/**
 * An attribute's value exactly as written in the source, ready to be put
 * between double quotes. Keeping the source text (and not the parsed value)
 * keeps character references and the file's own encoding intact.
 */
function sourceAttributeValue(source, name, location) {
  const afterName = source.slice(location.startOffset + name.length, location.endOffset);
  const match = ATTRIBUTE_VALUE.exec(afterName);
  if (match === null) {
    return '';
  }
  return (match[1] ?? match[2] ?? match[3]).replaceAll('"', '&quot;');
}

/**
 * Build the `<svg>` for a placeholder. Attributes are applied in order of
 * precedence: the icon's defaults, then the plugin options, then the
 * placeholder's own attributes. Class names from all three are combined.
 */
function renderIcon(icon, options, element, source) {
  const attributes = new Map();
  // Attribute names are case-insensitive in HTML, so `viewbox` on a
  // placeholder overrides the icon's `viewBox`.
  const names = new Map();
  const classNames = [];
  const set = (name, value) => {
    const key = name.toLowerCase();
    if (key === 'class') {
      classNames.push(...value.split(ASCII_WHITESPACE).filter(Boolean));
    }
    if (!names.has(key)) {
      names.set(key, name);
    }
    attributes.set(names.get(key), value);
  };

  for (const [name, value] of Object.entries(icon.attrs)) {
    set(name, String(value));
  }
  for (const [name, value] of options) {
    set(name, value);
  }
  const locations = element.sourceCodeLocation.attrs;
  for (const { name } of element.attrs) {
    if (name !== 'data-feather') {
      set(name, sourceAttributeValue(source, name, locations[name]));
    }
  }
  attributes.set(names.get('class'), [...new Set(classNames)].join(' '));

  const attributeList = [...attributes].map(([name, value]) => `${name}="${value}"`).join(' ');
  return `<svg ${attributeList}>${icon.contents}</svg>`;
}

/**
 * Find the placeholders in a document. Returns the source ranges to replace
 * and the placeholders whose icon does not exist.
 */
function findPlaceholders(source, options) {
  // Scripting is off so that `<noscript>` content, which is only shown when
  // scripts can't run, is parsed as HTML and its icons are rendered too.
  const document = parse(source, { sourceCodeLocationInfo: true, scriptingEnabled: false });
  const replacements = [];
  const unknown = new Map();

  const visit = (node) => {
    const name = node.attrs?.find((attribute) => attribute.name === 'data-feather')?.value;
    const startTag = node.sourceCodeLocation?.startTag;
    if (name !== undefined && startTag !== undefined) {
      const { endTag } = node.sourceCodeLocation;
      if (Object.hasOwn(icons, name)) {
        // Without an explicit end tag (`<i data-feather="x"/>` or an unclosed
        // `<i>`), the parser decides where the element ends, often after
        // content the author did not mean to put inside it. Only the start
        // tag is replaced then, and the content after it is kept.
        replacements.push({
          start: startTag.startOffset,
          end: (endTag ?? startTag).endOffset,
          svg: renderIcon(icons[name], options, node, source),
        });
        if (endTag !== undefined) {
          return;
        }
      } else {
        unknown.set(startTag.startOffset, { name, line: startTag.startLine, column: startTag.startCol });
      }
    }
    node.childNodes?.forEach(visit);
    if (node.content !== undefined) {
      visit(node.content);
    }
  };
  visit(document);

  // The parser can produce several elements from one start tag (for example
  // when it reopens an unclosed `<i>`). They share a start offset, so keep the
  // narrowest replacement and drop any that overlap one already kept.
  replacements.sort((a, b) => a.start - b.start || a.end - b.end);
  const kept = [];
  for (const replacement of replacements) {
    if (kept.length === 0 || replacement.start >= kept.at(-1).end) {
      kept.push(replacement);
    }
  }
  return { replacements: kept, unknown: [...unknown.values()] };
}

/**
 * Render the placeholders in an HTML buffer. Every byte outside the
 * placeholders is copied unchanged, whatever the file's encoding, as long as
 * it is ASCII-compatible (UTF-8, Windows-1252, Shift_JIS, Big5 and so on).
 */
function featherifyBuffer(buffer, options, warn) {
  // Latin-1 maps each byte to one character, so string offsets are byte
  // offsets and no byte sequence can fail to decode.
  const source = buffer.toString('latin1');
  if (!MARKER.test(source)) {
    return buffer;
  }

  const { replacements, unknown } = findPlaceholders(source, options);
  unknown.forEach(warn);
  if (replacements.length === 0) {
    return buffer;
  }

  const chunks = [];
  let offset = 0;
  for (const { start, end, svg } of replacements) {
    chunks.push(buffer.subarray(offset, start), Buffer.from(svg, 'latin1'));
    offset = end;
  }
  chunks.push(buffer.subarray(offset));
  return Buffer.concat(chunks);
}

async function featherifyFile(file, options) {
  if (file.isNull()) {
    return;
  }

  const warn = ({ name, line, column }) => {
    const where = file.path ? `${path.relative(file.cwd, file.path)}:${line}:${column}` : `line ${line}, column ${column}`;
    console.warn(`${PLUGIN_NAME}: ${JSON.stringify(name)} is not a Feather icon, so it was left unchanged (${where})`);
  };

  if (file.isStream()) {
    // Placeholders can be anywhere in the document, so the whole file has to
    // be read before any of it can be written.
    const chunks = [];
    for await (const chunk of file.contents) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    const contents = featherifyBuffer(Buffer.concat(chunks), options, warn);
    file.contents = Readable.from([contents], { objectMode: false });
    return;
  }

  file.contents = featherifyBuffer(file.contents, options, warn);
}

/**
 * Create a gulp plugin stream that replaces every element with a
 * `data-feather` attribute with the SVG markup of that Feather icon.
 *
 * @param {Record<string, string | number | boolean | null | undefined>} [attrs]
 *   Attributes to set on every `<svg>`. A placeholder's own attributes take
 *   precedence, and class names are combined.
 * @returns {import('node:stream').Transform}
 */
function featherify(attrs) {
  const options = normalizeOptions(attrs);

  return new Transform({
    objectMode: true,
    transform(file, _encoding, callback) {
      featherifyFile(file, options).then(
        () => callback(null, file),
        (error) => callback(new PluginError(PLUGIN_NAME, error, { fileName: file.path })),
      );
    },
  });
}

module.exports = featherify;
