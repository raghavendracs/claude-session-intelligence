#!/usr/bin/env node
import { program } from 'commander'
import chalk from 'chalk'
import ora from 'ora'
import inquirer from 'inquirer'
import { listSessions, parseSession, getSessionsDir } from './parser.js'
import { exportSession } from './exporter.js'
import { writeFileSync, existsSync } from 'fs'
import { join } from 'path'
import { execSync } from 'child_process'

program
  .name('cc-share')
  .description('Share Claude Code sessions with your team')
  .version('1.0.0')

// ─── list ────────────────────────────────────────────────────────────────────
program
  .command('list')
  .alias('ls')
  .description('List recent Claude Code sessions')
  .option('-n, --limit <n>', 'number of sessions to show', '15')
  .action(opts => {
    const sessions = listSessions(parseInt(opts.limit))

    if (sessions.length === 0) {
      console.log(chalk.yellow('\nNo sessions found in ' + getSessionsDir()))
      console.log(chalk.dim('Make sure you have run at least one Claude Code session.\n'))
      return
    }

    console.log()
    console.log(chalk.bold('  Recent Claude Code sessions'))
    console.log(chalk.dim('  ' + getSessionsDir()))
    console.log()

    sessions.forEach((s, i) => {
      const num   = chalk.dim(`  ${String(i + 1).padStart(2)}.`)
      const time  = chalk.dim(s.modified.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' +
                              s.modified.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))
      const proj  = chalk.cyan(s.project.slice(0, 30).padEnd(30))
      const msgs  = chalk.dim(`${s.msgCount} events`)
      const title = chalk.white(s.title.slice(0, 60))
      console.log(`${num} ${time}  ${proj}  ${msgs.padEnd(12)}  ${title}`)
    })

    console.log()
    console.log(chalk.dim('  Run: cc-share export     — pick a session and export to markdown'))
    console.log(chalk.dim('  Run: cc-share gist       — publish to GitHub Gist (requires gh CLI)'))
    console.log()
  })

// ─── export ──────────────────────────────────────────────────────────────────
program
  .command('export [session-id]')
  .description('Export a session to a markdown file')
  .option('-o, --output <file>', 'output file path')
  .action(async (sessionId, opts) => {
    const sessions = listSessions(30)
    if (sessions.length === 0) {
      console.log(chalk.yellow('No sessions found.'))
      return
    }

    let session
    if (sessionId) {
      session = sessions.find(s => s.id.startsWith(sessionId))
      if (!session) {
        console.log(chalk.red(`Session "${sessionId}" not found. Run cc-share list to see available sessions.`))
        return
      }
    } else {
      const { chosen } = await inquirer.prompt([{
        type: 'list',
        name: 'chosen',
        message: 'Pick a session to export:',
        pageSize: 15,
        choices: sessions.map((s, i) => ({
          name: `${s.modified.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${s.modified.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}  ${s.project.slice(0, 25).padEnd(26)}  ${s.title.slice(0, 55)}`,
          value: i,
        })),
      }])
      session = sessions[chosen]
    }

    const slug = session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
    const outFile = opts.output || `${slug}.md`

    const spinner = ora(`Exporting session…`).start()
    try {
      const { events } = exportSession(session, outFile)
      spinner.succeed(`Exported to ${chalk.cyan(outFile)}`)
      console.log()
      console.log(chalk.dim(`  ${events.length} events  |  ${session.title.slice(0, 60)}`))
      console.log()
      console.log(chalk.dim('  Share this file with your teammate, or run:'))
      console.log(chalk.dim(`  cc-share gist  —  to publish to GitHub Gist`))
      console.log()
    } catch (e) {
      spinner.fail(`Export failed: ${e.message}`)
    }
  })

// ─── gist ────────────────────────────────────────────────────────────────────
program
  .command('gist [session-id]')
  .description('Publish a session to GitHub Gist (requires gh CLI)')
  .option('--public', 'make the gist public (default: secret)')
  .action(async (sessionId, opts) => {
    // Check gh CLI is available
    try { execSync('gh --version', { stdio: 'ignore' }) }
    catch {
      console.log(chalk.red('\n  GitHub CLI (gh) not found.'))
      console.log(chalk.dim('  Install it from: https://cli.github.com\n'))
      return
    }

    const sessions = listSessions(30)
    if (sessions.length === 0) { console.log(chalk.yellow('No sessions found.')); return }

    let session
    if (sessionId) {
      session = sessions.find(s => s.id.startsWith(sessionId))
      if (!session) { console.log(chalk.red(`Session "${sessionId}" not found.`)); return }
    } else {
      const { chosen } = await inquirer.prompt([{
        type: 'list',
        name: 'chosen',
        message: 'Pick a session to publish as a Gist:',
        pageSize: 15,
        choices: sessions.map((s, i) => ({
          name: `${s.modified.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${s.modified.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}  ${s.project.slice(0, 25).padEnd(26)}  ${s.title.slice(0, 55)}`,
          value: i,
        })),
      }])
      session = sessions[chosen]
    }

    const slug = session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
    const tmpFile = `/tmp/${slug}.md`

    const spinner = ora('Exporting session…').start()
    try {
      exportSession(session, tmpFile)
      spinner.text = 'Publishing to GitHub Gist…'

      const visibility = opts.public ? '--public' : '--public=false'
      const desc = `Claude Code session: ${session.title.slice(0, 80)}`
      const out = execSync(
        `gh gist create "${tmpFile}" ${visibility} --desc "${desc.replace(/"/g, "'")}"`,
        { encoding: 'utf8' }
      ).trim()

      spinner.succeed('Published!')
      console.log()
      console.log('  ' + chalk.bold('Gist URL:') + '  ' + chalk.cyan(out))
      console.log()
      console.log(chalk.dim('  Send this link to your teammate. They can read it directly on GitHub.'))
      console.log()
    } catch (e) {
      spinner.fail(`Failed: ${e.message}`)
    }
  })

// ─── preview ─────────────────────────────────────────────────────────────────
program
  .command('preview [session-id]')
  .description('Print a session summary to the terminal')
  .action(async (sessionId) => {
    const sessions = listSessions(30)
    if (sessions.length === 0) { console.log(chalk.yellow('No sessions found.')); return }

    let session
    if (sessionId) {
      session = sessions.find(s => s.id.startsWith(sessionId))
      if (!session) { console.log(chalk.red(`Session "${sessionId}" not found.`)); return }
    } else {
      const { chosen } = await inquirer.prompt([{
        type: 'list',
        name: 'chosen',
        message: 'Pick a session to preview:',
        pageSize: 15,
        choices: sessions.map((s, i) => ({
          name: `${s.modified.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${s.modified.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}  ${s.project.slice(0, 25).padEnd(26)}  ${s.title.slice(0, 55)}`,
          value: i,
        })),
      }])
      session = sessions[chosen]
    }

    const events = parseSession(session.file)
    console.log()
    console.log(chalk.bold('  ' + session.title))
    console.log(chalk.dim('  ' + session.project + '  ·  ' + session.modified.toLocaleString('en-GB')))
    console.log()

    let count = 0
    for (const event of events) {
      if (count > 12) { console.log(chalk.dim(`  … ${events.length - count} more events`)); break }

      if (event.type === 'user') {
        console.log(chalk.bold.blue('  You  ') + event.text.trim().split('\n')[0].slice(0, 100))
        count++
      }
      if (event.type === 'assistant') {
        if (event.tools.length > 0) {
          for (const t of event.tools) {
            const p = t.input?.path || t.input?.command || t.input?.query || ''
            console.log(chalk.dim('  ↳ ') + chalk.yellow(t.name) + (p ? chalk.dim(' ' + String(p).slice(0, 70)) : ''))
          }
        }
        if (event.text.trim()) {
          console.log(chalk.green('  Claude  ') + event.text.trim().split('\n')[0].slice(0, 100))
        }
        count++
      }
    }
    console.log()
  })

program.parse()
