import type { EngineInterface, Register } from 'claude-code'

// gsdt-flow-fresh — part of gsd-toolkit, installed by gsdt-setup.
//
// /gsdt-flow --auto runs a phase step after step, and each step used to
// start with everything the earlier ones left in the context (often 100–240k
// tokens), re-read on every call. A step needs none of it: it reads its inputs
// from the phase folder, and gsdt-flow-next rebuilds where the phase is.
//
// So: when gsdt-flow-next (run by the main session, not a helper) names a step
// other than the one before, and the context is already big, the mod ends the
// turn there, then runs /clear and /gsdt-flow <the same arguments>. The new
// session asks gsdt-flow-next again and starts that step fresh.
//
// Only a session that runs the flow itself: /gsdt-flow was typed (or the gsdt-flow skill
// called) in it, and the lookup must carry --auto. A manual lookup leaves the turn alone.
// Nor a headless run (`claude -p`, the SDK): nobody is there
// to type, so the turn would only end empty, with no /clear and /gsdt-flow after it.
// In a headless flow step, run local Agent helpers in the foreground instead.
//
// GSDT_FLOW_FRESH=0 in the environment turns it off; GSDT_FLOW_FRESH_MIN=<tokens>
// moves the size below which a session is not worth clearing.
//
// Fable plans, Opus builds: when the next step is `execute` and the session runs
// on Fable, the mod also ends the turn there (whatever the context size), runs
// /model opus, then /gsdt-flow <the same arguments>. GSDT_FLOW_EXEC_MODEL=<model>
// names another model; GSDT_FLOW_EXEC_MODEL=0 turns the switch off.

/** clear only when the context holds at least this many tokens (GSDT_FLOW_FRESH_MIN) */
const MIN_TOKENS = 100_000
/** steps that need what was just said or done in the session: the screens answer; the screens the
 *  UI-SPEC session just wrote, which it shows the user for the yes (ui-agree); the review findings it
 *  checked and showed, which the same session folds into the plans (replan) */
const KEEP_CONTEXT_STEPS = new Set(['ui-decision', 'ui-agree', 'replan', 'done'])
/** the model `execute` gets when the session runs on Fable (GSDT_FLOW_EXEC_MODEL) */
const EXEC_MODEL = 'opus'
/** the step that builds */
const EXEC_STEP = 'execute'
/** Match the local flow call and an optional trailing redirect, without carrying
 *  the redirect into the restarted skill. Reject --repo and other flags. One statement
 *  of a command: flowLookup takes a joined command apart first. */
const FLOW_NEXT = /^[ \t]*gsdt-flow-next[ \t]+([0-9]+(?:\.[0-9]+)*(?:[ \t]+--(?:auto|ui|no-ui))*)(?:[ \t]+[0-9]*>[ \t]*(?:&[0-9]+|[\w./-]+))?[ \t]*$/
/** the flow skill's name: `gsdt-flow`, or a plugin's `<plugin>:gsdt-flow` */
const FLOW_SKILL = /^(?:[^:\s]+:)?gsdt-flow$/

type FlowSession = {
  worktree: string
  lastStep?: string
  pending?: { args: string; clear: boolean; model?: string }
}

/** a lookup found in a Bash command */
type Lookup = {
  /** what the restarted /gsdt-flow gets */
  args: string
  /** how many calls before it print a step= line of their own */
  stepsBefore: number
  /** the folders the command changes to before it */
  cds: string[]
}

/** a here-document's text is not commands: drop it, keep the line that opens it */
function withoutHeredocs(command: string): string {
  const lines = command.split('\n')
  const kept: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    kept.push(line)
    for (const m of line.matchAll(/(?<!<)<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1/g)) {
      const end = lines.findIndex((l, n) => n > i && l.trim() === m[2])
      if (end > i) i = end
    }
  }
  return kept.join('\n')
}

/** the statements of a shell command at its top level, split at `;`, `&&`, `||` and line ends, each
 *  up to its first pipe. Quoted text, comments and (…) stay out of the splitting. null = a quote is
 *  left open: not understood. */
function statements(command: string): string[] | null {
  const text = withoutHeredocs(command)
  const found: string[] = []
  let now = ''
  let quote = ''
  let depth = 0
  let piped = false
  const close = () => {
    found.push(now.trim())
    now = ''
    piped = false
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? ''
    const two = text.slice(i, i + 2)
    let taken = c
    if (c === '\\' && quote !== "'") {
      taken = two
      i++
    } else if (quote !== '') {
      if (c === quote) quote = ''
    } else if (c === "'" || c === '"') {
      quote = c
    } else if (c === '#' && /^$|[\s;|&(]/.test(text[i - 1] ?? '')) {
      while (i + 1 < text.length && text[i + 1] !== '\n') i++
      continue
    } else if (c === '(') {
      depth++
    } else if (c === ')') {
      depth = Math.max(0, depth - 1)
    } else if (depth === 0) {
      if (two === '&&' || two === '||') {
        close()
        i++
        continue
      }
      if (c === ';' || c === '\n') {
        close()
        continue
      }
      if (c === '|') piped = true
    }
    if (!piped) now += taken
  }
  if (quote !== '') return null
  close()
  return found
}

/** the last flow lookup in a command. Agents nearly always join it with other commands
 *  (a commit before it, `| head` or `gsdt-rules` after it). */
function flowLookup(command: string): Lookup | undefined {
  let lookup: Lookup | undefined
  let steps = 0
  const cds: string[] = []
  for (const s of statements(command) ?? []) {
    const cd = /^(?:cd|pushd|popd)(?:[ \t]+(.*))?$/.exec(s)
    if (cd !== null) cds.push((s.startsWith('cd') ? cd[1] ?? '' : '').trim())
    const args = FLOW_NEXT.exec(s)?.[1]?.replace(/[ \t]+/g, ' ')
    if (args !== undefined) lookup = { args, stepsBefore: steps, cds: [...cds] }
    if (/^gsdt-flow-next[ \t]/.test(s) && !/[ \t]--(?:reviewer|all|json)\b/.test(s)) steps++
  }
  return lookup
}

/** is every `cd` before the lookup a plain full path inside this worktree? Anything else (a variable,
 *  a relative path) may be another phase's copy. */
async function staysIn($: Pick<EngineInterface, 'vcs'>, cds: string[], worktree: string): Promise<boolean> {
  for (const cd of cds) {
    const dir = /^(["']?)(\/[^"'$`\\*?~]*)\1$/.exec(cd)?.[2]
    if (dir === undefined) return false
    const copy = await $.vcs.detect({ path: dir }).catch(() => null)
    if (copy?.root !== worktree) return false
  }
  return true
}

/** the worktree the session runs in. Top level on purpose: Claude Code loads a
 *  module only when every function that is given `$` is declared at the top of the file. */
async function currentWorktree($: Pick<EngineInterface, 'session' | 'vcs'>): Promise<string> {
  const cwd = await $.session.cwd()
  // session.repo().root is shared by all linked worktrees. Resolve the current copy.
  const copy = await $.vcs.detect({ path: cwd }).catch(() => null)
  return copy?.root ?? cwd
}

export const register: Register = on => {
  const sessions = new Map<string, FlowSession>()
  const remoteCalls = new Set<string>()
  const enterFlow = (id: string, worktree: string) => {
    if (sessions.get(id)?.worktree !== worktree) sessions.set(id, { worktree })
  }

  on('prompt.submit', async ($, e, next) => {
    const name = e.command?.name
    const result = await next(e)
    if (name !== undefined && FLOW_SKILL.test(name) && result.drop === undefined) {
      enterFlow(await $.session.id(), await currentWorktree($))
    }
    return result
  })

  on('session.end', ($, e, next) => {
    // A /clear ends this conversation even though the process keeps running.
    sessions.delete(e.sessionId)
    return next(e)
  })

  on('tool.run', { tool: 'Skill' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined && FLOW_SKILL.test(e.skill) && !('deny' in ran && ran.deny !== undefined) && !ran.isError) {
      enterFlow(await $.session.id(), await currentWorktree($))
    }
    return ran
  })

  on('tool.run', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId !== undefined || 'deny' in ran && ran.deny !== undefined || ran.isError) return ran
    const lookup = flowLookup(e.command)
    if (lookup === undefined) return ran
    const { args } = lookup
    const stdout = (ran.result as { stdout?: string } | undefined)?.stdout ?? ''
    const steps = [...stdout.matchAll(/^step=(\S+)/gm)].map(m => m[1])
    const step = steps[lookup.stepsBefore] ?? steps.at(-1)
    if (step === undefined) return ran

    const id = await $.session.id()
    const session = sessions.get(id)
    if (session === undefined || await currentWorktree($) !== session.worktree) return ran
    if (!(await staysIn($, lookup.cds, session.worktree))) return ran
    const headless = (await $.session.surfaces()).length === 0
    // Manual calls may establish the active step for headless helper handling.
    // They must never enqueue a handoff, or leave an earlier handoff armed.
    if (!args.split(' ').includes('--auto')) {
      if (headless) session.lastStep = step
      session.pending = undefined
      return ran
    }
    const before = session.lastStep
    session.lastStep = step
    // Headless runs cannot start /clear and /gsdt-flow after ending the turn.
    if (headless) return ran
    const model = await execModel(step, before)
    const clear = await freshWanted(step, before)
    if (!clear && model === undefined) return ran

    if (sessions.get(id) !== session) return ran
    session.pending = { args, clear, model }
    const what = [clear ? 'cleared' : '', model !== undefined ? `switched to ${model}` : ''].filter(Boolean).join(' and ')
    return {
      ...ran,
      isEnd: true,
      context: [
        `gsdt-flow-fresh: this session is ${what} now and /gsdt-flow ${args} ` +
          `starts the step "${step}" then. Do nothing more in this turn.`,
      ],
    }

    /** the model to switch to before `step`, or undefined (not `execute`, not on Fable, or off) */
    async function execModel(step: string, before: string | undefined): Promise<string | undefined> {
      if (step !== EXEC_STEP || before === EXEC_STEP) return undefined
      const raw = (await $.env.get('GSDT_FLOW_EXEC_MODEL'))?.trim()
      if (raw === '0' || raw === 'off') return undefined
      const current = await $.session.model()
      if (!/fable/i.test(current)) return undefined
      return raw !== undefined && raw !== '' ? raw : EXEC_MODEL
    }

    /** a new step in a big context: worth a /clear */
    async function freshWanted(step: string, before: string | undefined): Promise<boolean> {
      if (before === undefined || before === step || KEEP_CONTEXT_STEPS.has(step)) return false
      if ((await $.env.get('GSDT_FLOW_FRESH')) === '0') return false
      const minRaw = await $.env.get('GSDT_FLOW_FRESH_MIN')
      const min = minRaw !== undefined && /^[0-9]+$/.test(minRaw) ? Number.parseInt(minRaw, 10) : MIN_TOKENS
      const { context } = await $.session.usage()
      return (context.tokens ?? 0) >= min
    }
  })

  on('tool.run', { tool: 'Agent' }, async ($, e, next) => {
    if (e.isolation !== 'remote') return next(e)
    remoteCalls.add(e.tool_use_id)
    try {
      return await next(e)
    } finally {
      remoteCalls.delete(e.tool_use_id)
    }
  })

  on('agent.spawn', async ($, e, next) => {
    if (!e.background || e.tool_use_id === '' || remoteCalls.has(e.tool_use_id) || e.isTeammate || e.workflow || e.resume) return next(e)
    const session = sessions.get(await $.session.id())
    if (!session?.lastStep || session.lastStep === 'done' || (await $.session.surfaces()).length !== 0) return next(e)
    if (await currentWorktree($) !== session.worktree) return next(e)
    // Claude still forces background for remote isolation or an agent definition that requires it.
    return next({ ...e, background: false })
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done
    const id = await $.session.id()
    const session = sessions.get(id)
    if (session?.pending === undefined) return done
    const { args, clear, model } = session.pending
    session.pending = undefined
    if (e.reason !== 'answer') return done // the person stopped it: leave the session as it is
    const by = [clear ? '/clear' : '', model !== undefined ? `/model ${model}` : '', `/gsdt-flow ${args}`].filter(Boolean).join(', then ')
    // Outside the hook: a command can not run inside a hook the turn waits on.
    $.clock.after(1, async () => {
      try {
        if (sessions.get(id) !== session || await currentWorktree($) !== session.worktree) return
        $.ui.toast(`gsdt-flow-fresh: ${by}`)
        if (clear) await $.command.run({ command: 'clear' })
        if (model !== undefined) await $.command.run({ command: 'model', args: model })
        if (await currentWorktree($) !== session.worktree) return
        const restartedId = await $.session.id()
        // A plugin's own command can skip its hooks. Arm the fresh flow before it starts.
        enterFlow(restartedId, session.worktree)
        try {
          await $.command.run({ command: 'gsdt-flow', args })
        } catch (err) {
          if (restartedId !== id) sessions.delete(restartedId)
          throw err
        }
      } catch (err) {
        $.ui.toast(`gsdt-flow-fresh: could not start the next step (${String(err)}); type ${by}`)
      }
    })
    return done
  })
}
