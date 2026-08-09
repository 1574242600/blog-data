import { readdir, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { join, dirname } from 'node:path'

const POSTS_DIR = join(import.meta.dirname, '..', 'content', 'posts')
const PAGES_DIR = join(import.meta.dirname, '..', 'content', 'pages')

function parseFrontmatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?/)
  if (!m) throw new Error('frontmatter not found')

  const fm = {}
  let key = null
  for (const line of m[1].split('\n')) {
    if (/^\s*-\s+/.test(line) && key) {
      fm[key].push(line.replace(/^\s*-\s*/, '').replace(/^['"]|['"]$/g, '').trim())
      continue
    }
    const kv = line.match(/^([\w-]+):\s*(.*)$/)
    if (!kv) continue
    key = kv[1]
    const v = kv[2].replace(/^['"]|['"]$/g, '').trim()
    if (v === '') fm[key] = []
    else fm[key] = v
  }
  return { fm, body: raw.slice(m[0].length) }
}

function serializeFrontmatter(fm) {
  const quote = v => {
    if (
      /^[\[{\-!&*|>%@`"'?]/.test(v) ||
      /: /.test(v) ||
      v.startsWith(' ') ||
      v.endsWith(' ') ||
      v.includes(' #') ||
      v.startsWith('#') ||
      v === ''
    ) {
      return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
    }
    return v
  }

  const lines = ['---']
  for (const [k, v] of Object.entries(fm)) {
    if (v === undefined) continue
    if (Array.isArray(v)) {
      lines.push(`${k}:`)
      for (const item of v) lines.push(`  - ${item}`)
    } else {
      lines.push(`${k}: ${quote(String(v))}`)
    }
  }
  return lines.join('\n') + '\n---\n'
}

function stripMarkdown(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
    .replace(/\[[^\]]*\]:[^\n]*/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~-]{1,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function genDescription(body) {
  const text = body.split('<!--more-->')[0]
  const para = text
    .split(/\n\s*\n/)
    .map(p => stripMarkdown(p))
    .find(p => p.length > 0)

  const desc = (para ?? '').slice(0, 160)
  return desc || ''
}

const posts = (await readdir(POSTS_DIR)).filter(f => f.endsWith('.md'))
const report = []

for (const file of posts) {
  const raw = await readFile(join(POSTS_DIR, file), 'utf-8')
  const { fm, body } = parseFrontmatter(raw)

  if (fm.slug === 'about') {
    await mkdir(PAGES_DIR, { recursive: true })
    const pageFm = { title: fm.title || '关于' }
    await writeFile(
      join(PAGES_DIR, 'about.md'),
      serializeFrontmatter(pageFm) + body
    )
    await rm(join(POSTS_DIR, file))
    report.push(`about.md  ->  content/pages/about.md`)
    continue
  }

  if (!fm.slug) throw new Error(`missing slug in ${file}`)
  const pubDate = fm.pubDatetime ?? fm.date
  const modDate = fm.modDatetime ?? fm.update
  if (pubDate === undefined) throw new Error(`missing date in ${file}`)

  const newFm = {
    title: fm.title,
    description: fm.description || genDescription(body) || fm.title,
    pubDatetime: pubDate,
    ...(modDate && { modDatetime: modDate }),
    author: fm.author ?? 'Nworm',
    ...(fm.tags?.length && { tags: fm.tags }),
    ...(fm.draft !== undefined && { draft: fm.draft }),
    slug: fm.slug,
  }

  const newName = `${fm.slug}.md`
  await writeFile(join(POSTS_DIR, newName), serializeFrontmatter(newFm) + body)
  if (newName !== file) await rm(join(POSTS_DIR, file))
  report.push(`${file}  ->  ${newName}`)
}

console.log(report.join('\n'))
