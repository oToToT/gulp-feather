import type { Transform } from 'node:stream';

declare namespace featherify {
  /**
   * Attributes to set on every generated `<svg>` element. Values are escaped.
   * `null` and `undefined` values are ignored.
   */
  type Attributes = Readonly<Record<string, string | number | boolean | null | undefined>>;
}

/**
 * Create a gulp plugin stream that replaces every element with a
 * `data-feather` attribute with the SVG markup of that Feather icon.
 *
 * @param attrs Attributes to set on every `<svg>`. A placeholder's own
 *   attributes take precedence, and class names are combined.
 */
declare function featherify(attrs?: featherify.Attributes): Transform;

export = featherify;
