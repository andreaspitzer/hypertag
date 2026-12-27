# hypertag – API reference

The primary entry is the batteries-included **`hypertag`** barrel (ADR-0002): `import {fromUrl, metadata} from 'hypertag'` and you have the extractor. Reach for a single layer below (`hypertag/parse`, `hypertag/meta`, …) when you want to ship only that layer's footprint. Every layer up to and including `meta` is **HTML-in, string-only** – you hand it markup you already have and nothing reaches the network; `hypertag/fetch` is the single, deliberate exception. For the guided tour, examples, and benchmarks, see the [README](../README.md). TypeScript types ship in the package for all of these.

## `hypertag`

The batteries-included barrel and the entry most consumers use – a curated, **named-only** re-export of the whole public API, so the common case is one import:

```js
import {fromUrl, metadata, parse, select} from 'hypertag'
```

**Exports:** `parse`, `parseAttrs`, `stripComments`, `extend` (core); `select`; `sanitize`, `decode`, `cleanUrl`; `ld`, `asName`, `asUrl`; `metadata`, `extract`, `rules`, `favicon`, `favicons`, `ogImages`, `ogVideos`; `fromUrl`, `oembed`; `oembedEndpoint`, `providers`.

There is **no default export**. Names that would collide across layers stay on their own subpaths rather than the barrel: the `meta` source-helpers (`meta`, `link`, `content`, `attr`, `ld`, `ldName`, `ldUrl`) come only from `hypertag/meta`, and the `pick` / `.compile` helpers only from `hypertag/select` and `hypertag/ld` (so the barrel's `ld` is unambiguously the JSON-LD-layer function). ESM-only with `sideEffects:false`, so tree-shaking trims what you do not use; a size-minimizing consumer imports the specific layer instead (`hypertag/parse` is ~1.1 kB against the barrel's ~7.5 kB).

## `hypertag/meta`

The extractor – the point of the library. Turns HTML into the cooked link-preview card.

**`metadata(source, url?, options?)` → `object`** – the batteries-included extractor. With no `options` it returns the default 21-field card (`title`, `description`, `image`, `imageAlt`, `imageWidth`, `imageHeight`, `url`, `type`, `author`, `date`, `publisher`, `keywords`, `locale`, `themeColor`, `twitterCard`, `video`, `audio`, plus the derived `icon`, `domain`, `lang`, `contentType`).
- `url` *(string, optional)* – the page URL, base for resolving relative URL fields and the `/favicon.ico` fallback. A `<base href>` on the page takes precedence for relative URLs, as in browsers.
- `options.rules` *(Rules, optional)* – run the pure engine with your own rules instead (no `icon`/`domain`/… – just your fields).
- `options.oembedDiscovery` *(boolean, optional)* – also add `oembedUrl`, the page's oEmbed discovery endpoint (extraction only – fetches nothing). **Off by default:** a card already has title/image/description from the OG tags, so it's only worth it for the embed markup, or for URLs you can't scrape (see `hypertag/oembed`).

**`extract(source, url, rules)` → `object`** – the domain-agnostic engine. `rules` maps each field to `{ <normalizer>: [ ...sources ] }`, where `<normalizer>` is `text` / `url` / `raw` and each source is a helper below. `extract.compile(rules)` bakes it for reuse.

**Source helpers** (all variadic; arguments are preference order):
- `meta(...keys)` – a meta value under `property` **or** `name`, read from `content`.
- `link(...rels)` – a link's `href` by `rel` word.
- `content(...tags)` – an element's text content.
- `ld(...keys)` / `ldName(...keys)` / `ldUrl(...keys)` – a JSON-LD value, optionally coerced to a name or a URL.

**`favicons(source, url?)` → `Icon[]`** – every `<link rel*=icon>` resolved against `url` and ranked best-first (SVG / `sizes="any"`, then largest raster, then apple-touch-icon; `mask-icon` and hrefless links dropped; the first 100 are read). `Icon` is `{ url, rel, sizes, type }`.
**`favicon(source, url?)` → `string | null`** – the single best icon URL, or `/favicon.ico` at the origin when none is declared, or `null` when there is nothing and no `url`.
**`ogImages(source, url?)` / `ogVideos(source, url?)` → `Media[]`** – every `og:image` / `og:video` the page declares, in document order (the card holds only the first; at most 100 are returned). `Media` is `{ url }` plus `secureUrl`, `width`, `height`, `alt` and `type` when declared.
**`rules`** – the default (overridable) rules object.

The `meta` source-helpers (`meta`, `link`, `content`, `attr`, `ld`, `ldName`, `ldUrl`) are exported from this subpath, not from the `hypertag` barrel.

## `hypertag/fetch`

The one entry point that touches the network – a thin convenience wrapper so "URL in, card out" is a single call. Everything else takes HTML you already have.

**`fromUrl(url, options?)` → `Promise<Metadata>`** – fetch `url` with the runtime's native `fetch` (Node 18+, Deno, Bun, edge) and run `metadata()` on the response body.
- `options.fetch` *(function, optional)* – a `fetch` implementation to use instead of the global one.
- `options.rules` *(Rules, optional)* – a custom metadata rules table, forwarded to `metadata()`.
- any other `options` key passes through to `fetch` as request init (`headers`, `signal`, `method`, …); `redirect` defaults to `'follow'`.
- **Returns** the metadata card, resolved against the response's final (post-redirect) URL. Throws `TypeError` if no `fetch` is available.

Deliberately thin, and honest about its limits: the body is read as **UTF-8** (`res.text()`), and it applies **no SSRF policy**. For non-UTF-8 pages or untrusted URLs, pass an `options.fetch` that handles decoding or validates the target – the network's hard parts stay yours, by design.

**`oembed(endpoint, options?)` → `Promise<unknown>`** – fetch and parse an oEmbed endpoint (the `oembed` URL on the metadata card, or one resolved via `hypertag/oembed`), returning the provider's JSON payload. Same `options` pluggability as `fromUrl`.

## `hypertag/oembed`

An opt-in, pluggable oEmbed **provider registry**, curated to ~25 popular providers (of the ~380 in `oembed.com/providers.json`). It resolves a page URL to its provider's oEmbed endpoint **without needing the page HTML** – the case in-page discovery can't cover (antibot / JS-rendered SPAs like Twitter/X, TikTok, Instagram, whose HTML you can't scrape anyway). Pure and dependency-free (~1.4 kB); pair it with `hypertag/fetch`'s `oembed()` to fetch the payload.

**`oembedEndpoint(url, list?)` → `string | null`** – the ready-to-fetch oEmbed endpoint for `url` (target added as `url=`, `format=json`), or `null` when no provider matches.
- `list` *(Provider[], optional)* – override or extend the default registry (e.g. the full `providers.json`, or your own subset). A `Provider` is `{ name, endpoint, schemes }`, where `schemes` are URL patterns with `*` wildcards.

**`providers`** – the curated default registry array.

```js
import metadata from 'hypertag/meta'
import {oembedEndpoint} from 'hypertag/oembed'
import {oembed} from 'hypertag/fetch'

// discovery first (opt in with {oembedDiscovery:true} when you have the HTML), else the
// registry (for URLs you can't scrape, like TikTok/Twitter):
const card = metadata(html, url, {oembedDiscovery: true})
const endpoint = card.oembedUrl ?? oembedEndpoint('https://www.tiktok.com/@u/video/123')
const embed = endpoint ? await oembed(endpoint) : null   // the provider's embed markup + data
```

## `hypertag/parse`

The core, and the floor the extractor is built on. Scans HTML once and returns matched tags as plain objects – zero-dependency, edge-sized. Imported on its own (`import parse from 'hypertag/parse'`) it is the ~1.1 kB tiny primitive.

**`parse(source, tags, options?, cache?)` → `Tag[]`**
Scans `source` once and returns every matching tag as a plain object.
- `source` *(string)* – the HTML to scan.
- `tags` *(string | string[])* – tag name(s) to match; `'*'` matches every tag.
- `options` *(object, optional)* – `tagKey` (key for the tag name, default `'$tag'`), `content` (also capture element content, default `false`), `contentKey` (key for that content, default `'$content'`).
- `cache` *(Map, optional)* – a caller-owned memo; identical parses of the same `source` are returned from it. Create one per operation and thread it through; it holds no shared state, so concurrent async operations never mix.
- **Returns** an array of tags. Each attribute is its string value, or `true` when valueless; the tag name is under `tagKey`; with `content`, the element's content is under `contentKey`.

Tags inside comments, `<script>`, `<style>`, `<textarea>`, `<title>`, `<iframe>` and `<template>` are not live markup and are not returned; the elements themselves are. A `>` inside a quoted value does not end a tag. Attribute names are kept as written (`xml:lang`, `:href`); the first of duplicates wins. The time grows with the length of the input, also for hostile input.

**Known limit.** For speed, only the wanted tags are read. Markup written unescaped inside *another* tag's attribute value is therefore taken for real: `<div data-x="<link …>">` yields an extra `link`, and `<meta content="the <title> tag">` can hide the tags up to the next `</title>` when `meta` is not wanted. On 2,292 live pages, including 647 from sites about HTML, this never changed the result. If it matters to you, use a full parser such as parse5.

**`parseAttrs(tagText, tagKey?)` → `Tag | undefined`** – parse a single tag's text (e.g. `'<meta name=x>'`) into an attribute object; `undefined` if it isn't a tag.
**`stripComments(html)` → `string`** – remove `<!-- … -->` comments.
**`extend(tags, options?)` → `(source) => Tag[]`** – a parser pre-bound to `tags`/`options`.

## `hypertag/select`

**`select(source, selector, options?)` → `Tag[]`** – compile `selector` and run it against `source`.
- `selector` *(string)* – a tag plus attribute clauses (`link[rel=alternate]`), or a comma-separated list. Matching is case-insensitive; append `s` to a clause to force case-sensitive.
- `options` – same as `parse`.

**`select.compile(selector, options?)` → `(source) => Tag[]`** – compile once, reuse across pages.

**Operators.** A selector is a tag name (`link`, `*`, or omitted = `*`) plus any number of AND-combined attribute clauses:

| clause | matches |
| --- | --- |
| `[a]` | attribute present (valueless or empty counts) |
| `[a=v]` | value equals `v` |
| `[a!=v]` | value differs from `v`, or the attribute is absent |
| `[a^=v]` | value starts with `v` |
| `[a$=v]` | value ends with `v` |
| `[a*=v]` | value contains `v` |
| `[a~=v]` | `v` is one of the whitespace-separated words in the value |
| `[a\|=v]` | value equals `v` or starts with `v-` (`en` matches `en-GB`) |

Values may be unquoted, `'single'`, or `"double"` (the three are equivalent; unquoted is matched a little more loosely than a strict CSS tokenizer, so `[property=og:image]` is accepted without quotes). A comma-separated **selector list** unions its groups and returns matches in document order (`a[x], b[y]`). Matching is **case-insensitive by default** (name and value); append the CSS Level 4 **`s` flag** to a clause to force case-sensitive (`link[href=Logo.PNG s]`). Combinators (` `, `>`, `+`) and `.class`/`#id` shorthands are unsupported – hypertag builds no tree – and throw a `TypeError`.

**`pick(source, sources, options?)` → `string | Tag | undefined`** – the first usable value across `sources`, in preference order.
- `sources` *(Array)* – each entry is a selector string, or a `[selector, attr]` pair. A bare selector reads `options.attr`; reading `'$content'` gets element text.
- `options.attr` *(string)* – default attribute for bare-selector entries.
- **Returns** the first present, non-empty value (or the matched `Tag` when no attribute is named); `undefined` if nothing matches. `pick.compile(sources, options?)` bakes it. `pick` stays on this subpath (not the barrel), where it does not collide with the JSON-LD `pick`.

**Presets** – `og`, `twitter`, `icons`, `canonical`, `stylesheets`, `alternates`, `title`, `jsonld`, each `(source) => Tag[]`.

## `hypertag/sanitize`

**`sanitize(value, options?)` → same shape as `value`** – decode entities, collapse horizontal whitespace (line breaks kept), trim.
- `value` *(string | Tag | Tag[])* – booleans and other non-strings pass through unchanged; nullish returns nullish.
- `options.decode` *(function, optional)* – a full decoder to swap in for the built-in (e.g. `entities.decodeHTML`).

**`decode(text)` → `string`** – decode HTML character references (numeric + Windows-1252 remap + common named set).
**`cleanUrl(url, base?)` → `string`** – resolve `url` against `base` and strip credentials, `utm_*` params, and `#:~:text=` fragments. Returns the input unchanged if it isn't a parseable URL; nullish passes through.

## `hypertag/ld`

**`ld(source)` → `object[]`** – parse every JSON-LD `<script>` block (and each `@graph`) into a flat list of objects; invalid blocks are skipped.
**`pick(graph, ...keys)` → `unknown`** – first present value in `graph` for any of `keys`. Exported from this subpath (not the barrel), where it does not collide with the selector `pick`.
**`asName(value)` / `asUrl(value)` → `unknown`** – coerce JSON-LD's `{name}` / `{url}`-or-array shapes to a string.
