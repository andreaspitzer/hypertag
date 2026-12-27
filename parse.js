// Core layer (layer 0): the bare tag + attribute parser. One string scan returns a flat
// `Tag[]`, zero dependencies, edge-sized. Exposed at `hypertag/parse`.
const attrPattern = /([\w\-_]+)(?:\s*:?=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/gims
const commentPattern = /<!--[\s\S]*?-->/g
// The end of an opening tag: the first `>` outside a quoted value. A quote only opens a value
// right after `=`, so the apostrophe in `content=it's` is plain text.
const tagEndPattern = /=\s*(?:"[^"]*"|'[^']*')|>/g
// Elements whose content is not live markup: raw text, or an inert template.
const inert = 'script|style|template|textarea|title'
const inertPattern = new RegExp(`^(?:${inert})$`, 'i')

function extend(tags, options) {
  options = {...options}
  return source => parse(source, tags, options)
}

// `cache`, when given, is a caller-owned Map used to memoize identical (source, tags, mode)
// parses - so many scans of the same page collapse to one. It carries no shared or module-level
// state: create a fresh Map per logical operation and thread it through. Passing nothing (the
// normal case) parses without memoizing. This is what makes caching safe under any async
// interleaving - each operation owns its cache, so concurrent operations never mix.
function parse(source, tags, options, cache) {
  tags = Array.isArray(tags) ? tags : [tags]
  tags = tags.map(tag => (tag === '*' ? '[^/\\s<>]+' : tag))
  options = {
    tagKey: '$tag',
    contentKey: '$content',
    ...options
  }

  if (!cache) {
    return run(source, tags, options)
  }
  const key = `${options.content ? 'c' : ''}${options.tagKey} ${options.contentKey} ${tags.join('|')}`
  let bySource = cache.get(source)
  if (!bySource) {
    bySource = new Map()
    cache.set(source, bySource)
  }
  if (bySource.has(key)) {
    return bySource.get(key)
  }
  const result = run(source, tags, options)
  bySource.set(key, result)
  return result
}

// One forward pass. A regex finds the next place that matters - a wanted tag, a comment, or an
// element whose content is not markup - and the scan jumps past it, so a `<link>` inside a script,
// template or comment is never reported. Every search starts where the last one ended and a missing
// closer is looked for only once, so the time grows with the length of the page, never its square.
// An unclosed comment or element hides nothing: malformed input is still read.
//
// With `options.content`, each element also carries its content, verbatim, up to its matching
// close tag. Correct for raw-text elements (script, style, title, textarea); for elements that can
// nest it is best-effort and stops at the first close tag. An unclosed element is skipped.
function run(source, tags, {content, tagKey, contentKey}) {
  const names = tags.join('|')
  const wanted = new RegExp(`^(?:${names})$`, 'i')
  const start = new RegExp(`<(!--|(?:${names}|${inert})(?=[\\s/>]))`, 'gi')
  const closers = new Map()
  const results = []

  // The next closer of `name` at or after `from`; null when the rest of the page has none.
  const findClose = (name, from) => {
    if (!closers.has(name)) {
      const escaped = name.replace(/[^\w-]/g, '\\$&')
      closers.set(name, new RegExp(name === '!--' ? '-->' : `</${escaped}\\s*>`, 'gi'))
    }
    const pattern = closers.get(name)
    if (!pattern) return null
    pattern.lastIndex = from
    const found = pattern.exec(source)
    if (!found) closers.set(name, null)
    return found
  }

  for (let match = start.exec(source); match; match = start.exec(source)) {
    const name = match[1].toLowerCase()
    const isComment = name === '!--'
    let end = match.index + 2 // for a comment: `<!-->` is already a complete one
    let tag
    if (!isComment) {
      tagEndPattern.lastIndex = start.lastIndex
      let edge
      do edge = tagEndPattern.exec(source)
      while (edge && edge[0] !== '>')
      if (!edge) break // no later tag can end either
      end = tagEndPattern.lastIndex
      if (wanted.test(name)) tag = parseAttrs(source.slice(match.index, end), tagKey)
    }
    const withContent = tag && content
    const close = (isComment || withContent || inertPattern.test(name)) && findClose(name, end)
    if (withContent && close) tag[contentKey] = source.slice(end, close.index)
    if (tag && (close || !content)) results.push(tag)
    start.lastIndex = close ? close.index + close[0].length : Math.max(end, start.lastIndex)
  }
  return results
}

function parseAttrs(htmlTagText, tagKey = '$tag') {
  const attrs = {}

  attrPattern.lastIndex = 0
  let match = attrPattern.exec(htmlTagText)
  if (!match) {
    return
  }
  attrs[tagKey] = match[1]

  while ((match = attrPattern.exec(htmlTagText)) !== null) {
    const key = match[1]
    // The first of duplicate attributes wins, as in browsers.
    if (!Object.hasOwn(attrs, key)) attrs[key] = match[2] ?? match[3] ?? match[4] ?? true
  }
  return attrs
}

function stripComments(html) {
  // Nothing after the last `-->` can be a complete comment, so leave it out of the search.
  const end = html.lastIndexOf('-->') + 3
  return end === 2 ? html : html.slice(0, end).replace(commentPattern, '') + html.slice(end)
}

// The default export stays the callable `parse`, with the named helpers also attached as
// properties so `import parse from 'hypertag/parse'` gives `parse`, `parse.parseAttrs`, ...
Object.assign(parse, {parse, parseAttrs, stripComments, extend})

export default parse
export {parse, parseAttrs, stripComments, extend}
