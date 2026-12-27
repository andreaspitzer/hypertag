import test from 'ava'
import {metadata, favicon, favicons, ogImages, ogVideos} from '../meta.js'
import parse from '../parse.js'

const base = 'https://ex.com/a/page'
const urls = (html, url = base) => favicons(html, url).map(icon => icon.url)

// ---- attribute-name case -------------------------------------------------------------------
test('favicons: upper-case attribute names work and never throw', t => {
  const html = '<LINK REL="ICON" HREF="/x.png" SIZES="32X32" TYPE="image/PNG">'
  t.deepEqual(favicons(html, base), [
    {url: 'https://ex.com/x.png', rel: 'icon', sizes: '32x32', type: 'image/png'}
  ])
  t.is(metadata(html, base).icon, 'https://ex.com/x.png')
})

test('favicons: valueless attributes read as empty', t => {
  t.deepEqual(favicons('<link rel="icon" href="/x.png" sizes type>', base), [
    {url: 'https://ex.com/x.png', rel: 'icon', sizes: '', type: ''}
  ])
})

test('oembedUrl: an upper-case HREF is read', t => {
  const html = '<link TYPE="application/json+oembed" HREF="/o.json">'
  t.is(metadata(html, base, {oembedDiscovery: true}).oembedUrl, 'https://ex.com/o.json')
})

// ---- where a tag ends ----------------------------------------------------------------------
test('a > inside a quoted attribute value does not end the tag', t => {
  t.deepEqual(parse(`<link title="a > b" rel='x > y' href="/x.png">`, 'link'), [
    {$tag: 'link', title: 'a > b', rel: 'x > y', href: '/x.png'}
  ])
})

test('an inline SVG icon keeps its whole data URL', t => {
  const svg = `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><text y='.9em'>X</text></svg>`
  t.is(parse(`<link rel="icon" href="${svg}">`, 'link')[0].href, svg)
  t.true(urls(`<link rel="icon" href="${svg}">`)[0].startsWith('data:image/svg+xml,'))
})

test('an apostrophe in an unquoted value is not a quote', t => {
  t.deepEqual(parse(`<meta content=it's><meta content=ok>`, 'meta'), [
    {$tag: 'meta', content: `it's`},
    {$tag: 'meta', content: 'ok'}
  ])
})

test('an unclosed quote falls back to the next >', t => {
  t.is(parse('<link rel=icon href="/x.png><p>', 'link').length, 1)
})

test('a tag that is never closed is skipped', t => {
  t.deepEqual(parse('<link rel="a"><link rel="b"', 'link'), [{$tag: 'link', rel: 'a'}])
})

test('a slash may directly follow the tag name', t => {
  t.deepEqual(parse('<br/><link/rel=icon>', '*'), [{$tag: 'br'}, {$tag: 'link', rel: 'icon'}])
})

test('a longer tag name is not matched by its prefix', t => {
  t.deepEqual(parse('<linked rel="a"><link-x rel="b">', 'link'), [])
})

test('the first of duplicate attributes wins, as in browsers', t => {
  t.is(parse('<link href="/first" href="/second">', 'link')[0].href, '/first')
})

// ---- markup that is not live on the page ---------------------------------------------------
test('tags inside script, style, textarea, title, template and comments are ignored', t => {
  const fake = '<link rel="icon" href="/fake.png">'
  for (const name of ['script', 'style', 'textarea', 'title', 'template', 'SCRIPT']) {
    t.deepEqual(urls(`<${name}>${fake}</${name}><link rel="icon" href="/real.png">`), [
      'https://ex.com/real.png'
    ], name)
  }
  t.deepEqual(urls(`<!-- ${fake} --><link rel="icon" href="/real.png">`), ['https://ex.com/real.png'])
  t.deepEqual(urls(`<!--><link rel="icon" href="/real.png"><!-- x -->`), ['https://ex.com/real.png'])
})

test('a comment opener inside a script does not hide the page after it', t => {
  const html = '<script>var s = "<!--"</script><link rel="icon" href="/x.png"><!-- end -->'
  t.deepEqual(urls(html), ['https://ex.com/x.png'])
})

test('commented-out elements are ignored in content mode too', t => {
  t.is(metadata('<!-- <title>Old</title> --><title>New</title>', base).title, 'New')
})

test('an unclosed script or comment hides nothing', t => {
  t.deepEqual(urls('<script><link rel="icon" href="/x.png">'), ['https://ex.com/x.png'])
  t.deepEqual(urls('<!-- <link rel="icon" href="/x.png">'), ['https://ex.com/x.png'])
})

test('the raw-text element itself is still returned, with odd names in content mode', t => {
  t.deepEqual(parse('<script src="/a.js"></script>', 'script'), [{$tag: 'script', src: '/a.js'}])
  t.deepEqual(parse('<a(b>x</a(b>', '*', {content: true}), [{$tag: 'a', b: true, $content: 'x'}])
})

// ---- <base href> ---------------------------------------------------------------------------
test('<base href> is the base for relative URLs', t => {
  const html = `<BASE HREF="https://cdn.ex.com/r/"><link rel="icon" href="x.png">
    <link rel="canonical" href="p"><meta property="og:image" content="i.png">`
  const card = metadata(html, base)
  t.is(card.icon, 'https://cdn.ex.com/r/x.png')
  t.is(card.image, 'https://cdn.ex.com/r/i.png')
  t.is(card.url, 'https://cdn.ex.com/r/p')
  t.deepEqual(urls(html), ['https://cdn.ex.com/r/x.png'])
})

test('<base href> may be relative; the first one with an href wins', t => {
  const html = '<base target="_top"><base href="/r/"><base href="/no/"><link rel="icon" href="x.png">'
  t.deepEqual(urls(html), ['https://ex.com/r/x.png'])
})

test('an unusable <base> is ignored', t => {
  const icon = '<link rel="icon" href="x.png">'
  for (const href of ['data:text/html,x', 'javascript:0', 'http://[', 'https://[x']) {
    t.deepEqual(urls(`<base href="${href}">${icon}`), ['https://ex.com/a/x.png'], href)
  }
  t.deepEqual(urls(`<base>${icon}`), ['https://ex.com/a/x.png'])
  t.deepEqual(urls(`<base href>${icon}`), ['https://ex.com/a/x.png'])
})

test('the /favicon.ico fallback stays on the page origin, not the <base>', t => {
  t.is(favicon('<base href="https://cdn.ex.com/">', base), 'https://ex.com/favicon.ico')
})

// ---- every og:image / og:video -------------------------------------------------------------
test('ogImages: every image, each with its own properties', t => {
  const html = `
    <meta property="og:image" content="/1.png">
    <meta property="og:image:secure_url" content="https://ex.com/1s.png">
    <meta property="og:image:width" content="100">
    <meta property="og:image:height" content="50">
    <meta property="og:image:alt" content="A &amp; B">
    <meta name="OG:IMAGE" content="/2.png">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:constructor" content="x">
    <meta property="og:title" content="T">`
  t.deepEqual(ogImages(html, base), [
    {url: 'https://ex.com/1.png', secureUrl: 'https://ex.com/1s.png', width: '100', height: '50', alt: 'A & B'},
    {url: 'https://ex.com/2.png', type: 'image/png'}
  ])
})

test('ogImages: og:image:url opens an image unless it repeats the current one', t => {
  const html = `
    <meta property="og:image:width" content="9">
    <meta property="og:image:url" content="/1.png">
    <meta property="og:image" content="/2.png">
    <meta property="og:image:url" content="/2.png">
    <meta property="og:image" content="">
    <meta property="og:image">`
  t.deepEqual(ogImages(html, base), [{url: 'https://ex.com/1.png'}, {url: 'https://ex.com/2.png'}])
  t.deepEqual(ogImages('<meta property="og:image:secure_url" content="https://ex.com/s.png">', base), [
    {url: 'https://ex.com/s.png'}
  ])
})

test('ogVideos: reads og:video the same way, and nothing gives an empty list', t => {
  t.deepEqual(ogVideos('<meta property="og:video" content="/v.mp4"><meta property="og:image" content="/i.png">', base), [
    {url: 'https://ex.com/v.mp4'}
  ])
  t.deepEqual(ogVideos('<p>', base), [])
})

// ---- hostile input -------------------------------------------------------------------------
// Each input used to take seconds, growing with the square of its length. The limit is far above
// a linear scan (milliseconds) and far below the old behaviour, so a slow CI machine stays green.
const hostile = {
  'unclosed link tags': '<link '.repeat(80_000),
  'one unclosed tag with spaces': `<link${' '.repeat(480_000)}`,
  'comment openers': '<!--'.repeat(120_000),
  'unclosed titles': '<title>'.repeat(70_000),
  'unclosed scripts': '<script>'.repeat(60_000),
  'unclosed html tags': '<html '.repeat(80_000),
  'open angle brackets': '<'.repeat(480_000),
  'unclosed quotes': `<link href="`.repeat(40_000),
  'long digits in sizes': `<link rel=icon href=/x sizes="${'1'.repeat(480_000)}">`,
  'spaces in sizes': `<link rel=icon href=/x sizes="${'1 '.repeat(240_000)}">`
}
for (const [name, html] of Object.entries(hostile)) {
  test.serial(`hostile input stays fast: ${name}`, t => {
    const start = performance.now()
    metadata(html, base)
    ogImages(html, base)
    parse(html, '*')
    parse.stripComments(html)
    t.true(performance.now() - start < 1500)
  })
}
