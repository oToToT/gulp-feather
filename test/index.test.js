'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { buffer: readAll } = require('node:stream/consumers');
const { describe, it } = require('node:test');
const { icons } = require('feather-icons');
const File = require('vinyl');

const featherify = require('..');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name));

/** The circle icon's SVG, written out by hand rather than generated. */
const circle = ({ strokeWidth = '2', className = 'feather feather-circle', viewBox = '0 0 24 24', extra = '' } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" class="${className}"${extra}><circle cx="12" cy="12" r="10"></circle></svg>`;

function makeFile(contents, filePath = 'src/page.html') {
  return new File({
    cwd: '/project',
    base: '/project/src',
    path: path.join('/project', filePath),
    contents: typeof contents === 'string' ? Buffer.from(contents) : contents,
  });
}

/** Send files through the plugin and resolve with every file it emits. */
function run(files, attrs) {
  return new Promise((resolve, reject) => {
    const output = [];
    const stream = featherify(attrs);
    stream.on('data', (file) => output.push(file));
    stream.on('error', reject);
    stream.on('end', () => resolve(output));
    for (const file of files) {
      stream.write(file);
    }
    stream.end();
  });
}

async function render(html, attrs) {
  const [file] = await run([makeFile(html)], attrs);
  return file.contents.toString();
}

describe('featherify()', () => {
  describe('rendering', () => {
    it("replaces a placeholder with the icon's SVG", async () => {
      assert.equal(await render('<i data-feather="circle"></i>'), circle());
    });

    it('keeps everything outside the placeholders byte for byte', async () => {
      const [file] = await run([makeFile(fixture('page.html'))]);
      assert.deepEqual(file.contents, fixture('page.expected.html'));
    });

    it('does not wrap fragments in <html>, <head> and <body>', async () => {
      assert.equal(
        await render('<nav>\n  <i data-feather="menu"></i> Menu\n</nav>\n'),
        `<nav>\n  ${icons.menu.toSvg()} Menu\n</nav>\n`,
      );
    });

    it('leaves no stale bytes behind when the output is shorter than the input', async () => {
      const html = `<span data-feather="x">${'fallback text '.repeat(100)}</span>!`;
      assert.equal(await render(html), `${icons.x.toSvg()}!`);
    });

    it('returns the original buffer when there is nothing to replace', async () => {
      for (const html of ['<p>No icons here</p>', '<script>"<i data-feather=circle></i>"</script>']) {
        const contents = Buffer.from(html);
        const [file] = await run([makeFile(contents)]);
        assert.equal(file.contents, contents);
      }
    });

    it('renders every file in the stream, in order', async () => {
      const output = await run([
        makeFile('<i data-feather="sun"></i>', 'src/a.html'),
        makeFile('<i data-feather="moon"></i>', 'src/b.html'),
      ]);
      assert.deepEqual(
        output.map((file) => [file.relative, file.contents.toString()]),
        [['a.html', icons.sun.toSvg()], ['b.html', icons.moon.toSvg()]],
      );
    });
  });

  describe('attributes', () => {
    it('applies the plugin options to every icon', async () => {
      const attrs = { class: 'foo bar', 'stroke-width': 1 };
      assert.equal(
        await render('<i data-feather="circle"></i><i data-feather="square"></i>', attrs),
        icons.circle.toSvg(attrs) + icons.square.toSvg(attrs),
      );
    });

    it('copies placeholder attributes, which take precedence over the options', async () => {
      const html = '<i data-feather="circle" id="my-circle" class="foo bar" stroke-width="1"></i>';
      assert.equal(
        await render(html, { 'stroke-width': 3, class: 'baz foo' }),
        circle({ strokeWidth: '1', className: 'feather feather-circle baz foo bar', extra: ' id="my-circle"' }),
      );
    });

    it('matches attribute names case-insensitively', async () => {
      const html = '<i data-feather="circle" VIEWBOX="0 0 12 12" Stroke-Width="1"></i>';
      assert.equal(
        await render(html, { 'STROKE-WIDTH': 3 }),
        circle({ viewBox: '0 0 12 12', strokeWidth: '1' }),
      );
    });

    it('removes duplicate class names', async () => {
      assert.equal(
        await render('<i data-feather="circle" class="feather b  a\tb"></i>', { class: 'a c' }),
        circle({ className: 'feather feather-circle a c b' }),
      );
    });

    it('keeps placeholder attribute values as written', async () => {
      const html = `<i data-feather="circle" title="a &amp; b" data-x='say "hi"' data-y=unquoted/ hidden></i>`;
      assert.equal(
        await render(html),
        circle({ extra: ' title="a &amp; b" data-x="say &quot;hi&quot;" data-y="unquoted/" hidden=""' }),
      );
    });

    it('escapes option values', async () => {
      assert.equal(
        await render('<i data-feather="circle"></i>', { title: 'Ünïcode & "quotes" <tags> 😀' }),
        circle({ extra: ' title="&#xdc;n&#xef;code &amp; &quot;quotes&quot; &lt;tags&gt; &#x1f600;"' }),
      );
    });

    it('turns numbers and booleans into strings and ignores null and undefined', async () => {
      const attrs = { 'stroke-width': 1.5, 'aria-hidden': true, focusable: false, id: undefined, class: null };
      assert.equal(
        await render('<i data-feather="circle"></i>', attrs),
        circle({ strokeWidth: '1.5', extra: ' aria-hidden="true" focusable="false"' }),
      );
    });

    it('rejects invalid options', () => {
      for (const attrs of [null, 'class', ['class'], 42]) {
        assert.throws(() => featherify(attrs), { plugin: 'gulp-feather', message: '`attrs` must be an object.' });
      }
      assert.throws(() => featherify({ 'bad name': 'x' }), {
        plugin: 'gulp-feather',
        message: '"bad name" is not a valid attribute name.',
      });
      for (const value of [{}, () => {}, Symbol('x'), 1n]) {
        assert.throws(() => featherify({ title: value }), {
          plugin: 'gulp-feather',
          message: 'The value of the "title" attribute must be a string, number or boolean.',
        });
      }
    });
  });

  describe('placeholders', () => {
    it('finds data-feather in any letter case', async () => {
      assert.equal(await render('<I DATA-Feather="circle"></I>'), circle());
    });

    it('replaces only the start tag of a placeholder without an end tag', async () => {
      assert.equal(
        await render('<a href="/"><i data-feather="menu"/> Menu</a>'),
        `<a href="/">${icons.menu.toSvg()} Menu</a>`,
      );
      // The parser reopens the unclosed <i> in the second paragraph; it must
      // not be rendered twice or swallow "two".
      assert.equal(await render('<p><i data-feather="circle">one</p><p>two</p>'), `<p>${circle()}one</p><p>two</p>`);
      assert.equal(
        await render('<i data-feather="sun"/><i data-feather="moon"/>'),
        icons.sun.toSvg() + icons.moon.toSvg(),
      );
    });

    it('replaces placeholders inside <template> and <noscript>', async () => {
      assert.equal(
        await render('<template><i data-feather="circle"></i></template><p><noscript><i data-feather="circle"></i></noscript>'),
        `<template>${circle()}</template><p><noscript>${circle()}</noscript>`,
      );
    });

    it('leaves scripts, styles, text areas and comments alone', async () => {
      const html = [
        '<script>"<i data-feather=circle></i>"</script>',
        '<style>/* <i data-feather="circle"></i> */</style>',
        '<textarea><i data-feather="circle"></i></textarea>',
        '<!-- <i data-feather="circle"></i> -->',
      ].join('\n');
      assert.equal(await render(html), html);
    });

    it('warns about unknown icons and leaves them unchanged', async (t) => {
      const warn = t.mock.method(console, 'warn', () => {});
      const html = '<p>\n  <i data-feather="nope"></i>\n  <span data-feather="toString"><i data-feather="circle"></i></span></p>';
      assert.equal(
        await render(html),
        `<p>\n  <i data-feather="nope"></i>\n  <span data-feather="toString">${circle()}</span></p>`,
      );
      assert.deepEqual(warn.mock.calls.map((call) => call.arguments), [
        ['gulp-feather: "nope" is not a Feather icon, so it was left unchanged (src/page.html:2:3)'],
        ['gulp-feather: "toString" is not a Feather icon, so it was left unchanged (src/page.html:3:3)'],
      ]);

      // A start tag the parser turns into several elements is reported once.
      warn.mock.resetCalls();
      await render('<p><i data-feather="nope">one</p><p>two</p>');
      assert.equal(warn.mock.callCount(), 1);
    });

    it('reports the line and column when the file has no path', async (t) => {
      const warn = t.mock.method(console, 'warn', () => {});
      await run([new File({ contents: Buffer.from('\n <i data-feather="nope"></i>') })]);
      assert.deepEqual(warn.mock.calls.map((call) => call.arguments), [
        ['gulp-feather: "nope" is not a Feather icon, so it was left unchanged (line 2, column 2)'],
      ]);
    });
  });

  describe('encodings', () => {
    it('keeps CRLF line endings and the byte order mark', async () => {
      assert.equal(
        await render('\uFEFF<p>\r\n<i data-feather="circle"></i>\r\n</p>\r\n'),
        `\uFEFF<p>\r\n${circle()}\r\n</p>\r\n`,
      );
    });

    it('copies bytes that are not UTF-8 unchanged', async () => {
      // "選單" ("menu") in Big5, which is not valid UTF-8, as text and in a
      // placeholder attribute.
      const big5 = Buffer.from([0xbf, 0xef, 0xb3, 0xe6]);
      const input = Buffer.concat([
        Buffer.from('<meta charset="big5"><a>'), big5,
        Buffer.from('<i data-feather="menu" aria-label="'), big5, Buffer.from('"></i></a>'),
      ]);
      const svg = icons.menu.toSvg();
      const openTagEnd = svg.indexOf('>');
      const expected = Buffer.concat([
        Buffer.from('<meta charset="big5"><a>'), big5,
        Buffer.from(`${svg.slice(0, openTagEnd)} aria-label="`), big5, Buffer.from(`"${svg.slice(openTagEnd)}</a>`),
      ]);

      const [file] = await run([makeFile(input)]);
      assert.deepEqual(file.contents, expected);
    });
  });

  describe('file types', () => {
    it('passes files without contents through', async () => {
      const file = new File({ path: '/project/src/dir' });
      const [output] = await run([file]);
      assert.equal(output, file);
      assert.equal(output.contents, null);
    });

    it('renders streamed files and keeps them streamed', async () => {
      const contents = Readable.from(['<p><i data-feath', Buffer.from('er="circle"></i></p>')]);
      const [file] = await run([makeFile(contents)]);
      assert.ok(file.isStream());
      assert.equal((await readAll(file.contents)).toString(), `<p>${circle()}</p>`);
    });

    it('reports errors from streamed files as plugin errors', async () => {
      const contents = new Readable({
        read() {
          this.destroy(new Error('read failed'));
        },
      });
      await assert.rejects(run([makeFile(contents)]), {
        plugin: 'gulp-feather',
        message: 'read failed',
        fileName: path.join('/project', 'src/page.html'),
      });
    });
  });
});
