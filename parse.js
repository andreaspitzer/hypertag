// Core layer (layer 0): the bare tag + attribute parser. One string scan returns a flat
// `Tag[]`, zero dependencies, edge-sized. Exposed at `hypertag/parse`.
const attrPattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
const commentPattern = /<!--[\s\S]*?-->/g
// Steps through a tag to its end: attribute values are passed over whole, so the first `>` found on
// its own is the end. A quote only counts right after `=`: `content=it's` is plain text.
const tagEndPattern = /=\s*(?:"[^"]*"|'[^']*'|[^\s"'>][^\s>]*)|>/g
// Regions that hold no live markup - comments, raw text, inert templates - and what closes each.
const inertNames = ['script', 'style', 'template', 'textarea', 'title', 'iframe']
const inertClosers = new Map([
  ['!--', /-->/g],
  ...inertNames.map(name => [name, new RegExp(`</${name}(?=[\\s/>])`, 'gi')])
])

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
  tags = tags.map(tag => (tag === '*' ? '[^/\\s<>!?][^/\\s<>]*' : tag))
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
// inert element - and the scan jumps past it, so a `<link>` inside a script, template or comment is
// never reported. Every search starts where the last one ended and a missing closer is looked for
// only once, so the time grows with the length of the page. An unclosed comment or element hides
// nothing: malformed input is still read.
//
// The price of this speed: other tags are not recognized, so their attribute values are read as if
// they were markup. An unescaped `<title>` in a `<meta content>` hides the tags up to the next
// `</title>` when only `link` is wanted. Real pages escape these (none of 2,292 checked was affected).
//
// With `options.content`, each element also carries its content, verbatim, up to its next close
// tag: exact for raw text (script, style, title, textarea), best-effort for elements that can nest.
// An unclosed element is skipped.
function run(source, tags, {content, tagKey, contentKey}) {
  const names = tags.join('|')
  const wanted = new RegExp(`^(?:${names})$`, 'i')
  const start = new RegExp(`<(!--|(?:${names}|${inertNames.join('|')})(?=[\\s/>]))`, 'gi')
  const findClose = closeFinder(source)
  const results = []
  let match
  while ((match = start.exec(source))) {
    const name = match[1].toLowerCase()
    if (name === '!--') {
      // Two back, because `<!-->` is already a whole comment.
      start.lastIndex = findClose(name, start.lastIndex - 2)?.end ?? start.lastIndex
      continue
    }
    const end = tagEnd(source, start.lastIndex)
    if (!end) break // no later tag ends either
    start.lastIndex = end
    const isWanted = wanted.test(name)
    const needsClose = inertClosers.has(name) || (isWanted && content)
    const close = needsClose ? findClose(name, end) : undefined
    if (close) start.lastIndex = close.end
    if (!isWanted || (content && !close)) continue
    const tag = parseAttrs(source.slice(match.index, end), tagKey)
    if (content && tag) tag[contentKey] = source.slice(end, close.start)
    if (tag) results.push(tag)
  }
  return results
}

// The index just past the `>` that ends the tag whose name ends at `from`, or 0 when none does.
function tagEnd(source, from) {
  tagEndPattern.lastIndex = from
  let match
  do match = tagEndPattern.exec(source)
  while (match && match[0] !== '>')
  return tagEndPattern.lastIndex
}

// Returns `(name, from) => {start, end}`: the next closer of `name` at or after `from`, or
// undefined. `from` must never go back. The few inert names are searched for directly. Any other
// name uses an index of all close tags, built once: a page can hold any number of names, and a
// search for each would be slow.
function closeFinder(source) {
  const unclosed = new Set()
  let index
  return (name, from) => {
    const pattern = inertClosers.get(name)
    if (!pattern) {
      index ??= indexCloseTags(source)
      const closers = index.get(name) ?? []
      while (closers.length && closers.at(-1).start < from) closers.pop()
      return closers.at(-1)
    }
    if (unclosed.has(name)) return undefined
    pattern.lastIndex = from
    const match = pattern.exec(source)
    const end = match && (name === '!--' ? pattern.lastIndex : source.indexOf('>', pattern.lastIndex) + 1)
    if (end) return {start: match.index, end}
    unclosed.add(name)
    return undefined
  }
}

// Every close tag by lower-case name, last one first.
function indexCloseTags(source) {
  const index = new Map()
  const pattern = /<\/([^\s/<>]+)(?=[\s/>])/g
  let match
  while ((match = pattern.exec(source))) {
    const end = source.indexOf('>', pattern.lastIndex) + 1
    if (!end) break
    const name = match[1].toLowerCase()
    if (!index.has(name)) index.set(name, [])
    index.get(name).push({start: match.index, end})
    pattern.lastIndex = end
  }
  for (const closers of index.values()) closers.reverse()
  return index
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
