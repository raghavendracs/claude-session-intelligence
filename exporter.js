import { parseSession, listSessions } from './parser.js'
import { writeFileSync } from 'fs'

const TOOL_ICONS = {
  read_file: '📄',
  write_file: '✏️',
  bash: '💻',
  computer: '🖥️',
  web_search: '🔍',
  edit_file: '✏️',
  str_replace_based_edit_tool: '✏️',
  run_code: '▶️',
}

function toolIcon(name = '') {
  for (const [k, v] of Object.entries(TOOL_ICONS)) {
    if (name.toLowerCase().includes(k)) return v
  }
  return '🔧'
}

function fmtTime(ts) {
  if (!ts) return ''
  return ts.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function toolSummary(tool) {
  const { name, input } = tool
  const icon = toolIcon(name)

  if (name?.includes('bash') || name?.includes('computer')) {
    const cmd = input?.command || input?.action || ''
    return `${icon} \`${String(cmd).slice(0, 100)}\``
  }
  if (name?.includes('read') || name?.includes('edit') || name?.includes('write') || name?.includes('str_replace')) {
    const path = input?.path || input?.file_path || input?.target_file || ''
    return `${icon} \`${path}\``
  }
  if (name?.includes('web_search')) {
    return `${icon} Search: "${input?.query || ''}"`
  }

  const firstVal = Object.values(input || {})[0]
  const hint = firstVal ? ` → \`${String(firstVal).slice(0, 60)}\`` : ''
  return `${icon} \`${name}\`${hint}`
}

export function toMarkdown(events, meta = {}) {
  const { title = 'Claude Code Session', project = '', date = new Date() } = meta
  const lines = []

  lines.push(`# ${title}`)
  lines.push('')

  const info = []
  if (project) info.push(`**Project:** \`${project}\``)
  info.push(`**Date:** ${date.toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`)
  const msgCount = events.filter(e => e.type === 'user').length
  const toolCount = events.reduce((n, e) => n + (e.tools?.length || 0), 0)
  info.push(`**Turns:** ${msgCount}  |  **Tool calls:** ${toolCount}`)
  lines.push(info.join('  \n'))
  lines.push('')
  lines.push('---')
  lines.push('')

  for (const event of events) {
    const time = fmtTime(event.ts)

    if (event.type === 'user') {
      lines.push(`### 👤 You${time ? ` · ${time}` : ''}`)
      lines.push('')
      lines.push(event.text.trim())
      lines.push('')
    }

    if (event.type === 'assistant') {
      lines.push(`### 🤖 Claude${time ? ` · ${time}` : ''}`)
      lines.push('')

      if (event.tools.length > 0) {
        for (const tool of event.tools) {
          lines.push(`> ${toolSummary(tool)}`)
        }
        lines.push('')
      }

      if (event.text.trim()) {
        lines.push(event.text.trim())
        lines.push('')
      }
    }

    if (event.type === 'tool_result') {
      // Collapse tool output — show just first 300 chars
      for (const out of event.outputs) {
        const snippet = out.trim().slice(0, 300)
        if (snippet) {
          lines.push('<details><summary>Tool output</summary>')
          lines.push('')
          lines.push('```')
          lines.push(snippet + (out.length > 300 ? '\n…' : ''))
          lines.push('```')
          lines.push('')
          lines.push('</details>')
          lines.push('')
        }
      }
    }
  }

  return lines.join('\n')
}

export function exportSession(session, outputPath) {
  const events = parseSession(session.file)
  const md = toMarkdown(events, {
    title: session.title,
    project: session.project,
    date: session.modified,
  })
  writeFileSync(outputPath, md, 'utf8')
  return { events, md }
}
