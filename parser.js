import { readFileSync, readdirSync, statSync } from 'fs'
import { join, basename } from 'path'
import { homedir } from 'os'

export function getSessionsDir() {
  return join(homedir(), '.claude', 'projects')
}

export function listSessions(limit = 20) {
  const root = getSessionsDir()
  const sessions = []

  try {
    const projects = readdirSync(root)
    for (const project of projects) {
      const projectPath = join(root, project)
      if (!statSync(projectPath).isDirectory()) continue

      const files = readdirSync(projectPath).filter(f => f.endsWith('.jsonl'))
      for (const file of files) {
        const filePath = join(projectPath, file)
        const stat = statSync(filePath)
        const firstLine = getFirstLine(filePath)
        const title = extractTitle(filePath)
        const msgCount = countMessages(filePath)

        sessions.push({
          id: file.replace('.jsonl', ''),
          project: decodeURIComponent(project).replace(homedir(), '~'),
          file: filePath,
          modified: stat.mtime,
          size: stat.size,
          title,
          msgCount,
        })
      }
    }
  } catch (e) {
    return []
  }

  return sessions
    .sort((a, b) => b.modified - a.modified)
    .slice(0, limit)
}

function getFirstLine(filePath) {
  try {
    const content = readFileSync(filePath, 'utf8')
    return content.split('\n')[0]
  } catch { return '' }
}

function extractTitle(filePath) {
  try {
    const content = readFileSync(filePath, 'utf8')
    const lines = content.split('\n').filter(Boolean)
    for (const line of lines) {
      try {
        const entry = JSON.parse(line)
        // Look for first user message
        if (entry.type === 'user' || entry.message?.role === 'user') {
          const text = extractText(entry.message?.content || entry.content)
          if (text) return text.slice(0, 80).replace(/\n/g, ' ')
        }
      } catch { continue }
    }
  } catch { }
  return 'Untitled session'
}

function countMessages(filePath) {
  try {
    const content = readFileSync(filePath, 'utf8')
    return content.split('\n').filter(Boolean).length
  } catch { return 0 }
}

function extractText(content) {
  if (!content) return ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block.type === 'text') return block.text
      if (typeof block === 'string') return block
    }
  }
  return ''
}

export function parseSession(filePath) {
  const content = readFileSync(filePath, 'utf8')
  const lines = content.split('\n').filter(Boolean)
  const events = []

  for (const line of lines) {
    try {
      const entry = JSON.parse(line)
      const event = normalizeEntry(entry)
      if (event) events.push(event)
    } catch { continue }
  }

  return events
}

function normalizeEntry(entry) {
  const ts = entry.timestamp ? new Date(entry.timestamp) : null

  // User message
  if (entry.type === 'user' || entry.message?.role === 'user') {
    const content = entry.message?.content || entry.content
    const text = extractText(content)
    if (!text) return null
    return { type: 'user', text, ts }
  }

  // Assistant message (may contain tool_use blocks)
  if (entry.type === 'assistant' || entry.message?.role === 'assistant') {
    const content = entry.message?.content || entry.content || []
    const blocks = Array.isArray(content) ? content : [{ type: 'text', text: content }]
    const result = { type: 'assistant', text: '', tools: [], ts }

    for (const block of blocks) {
      if (block.type === 'text') result.text += block.text
      if (block.type === 'tool_use') {
        result.tools.push({ name: block.name, input: block.input })
      }
    }
    if (!result.text && result.tools.length === 0) return null
    return result
  }

  // Tool result
  if (entry.type === 'tool') {
    const content = entry.content || []
    const results = Array.isArray(content) ? content : [content]
    const outputs = []
    for (const r of results) {
      const text = extractText(r.content)
      if (text) outputs.push(text)
    }
    if (outputs.length === 0) return null
    return { type: 'tool_result', outputs, ts }
  }

  return null
}
