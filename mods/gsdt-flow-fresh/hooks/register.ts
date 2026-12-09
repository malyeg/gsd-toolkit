import type { Register } from 'claude-code'

// gsdt-flow-fresh — part of gsd-toolkit, installed by gsdt-setup.
//
// /gsdt-flow runs a phase step after step in one session, and each step used to
// start with everything the earlier ones left in the context (often 100–240k
// tokens), re-read on every call. A step needs none of it: it reads its inputs
// from the phase folder, and gsdt-flow-next rebuilds where the phase is.
//
// So: when gsdt-flow-next (run by the main session, not a helper) names a step
// other than the one before, and the context is already big, the mod ends the
// turn there, then runs /clear and /gsdt-flow <the same arguments>. The new
// session asks gsdt-flow-next again and starts that step fresh.
//
// GSDT_FLOW_FRESH=0 in the environment turns it off; GSDT_FLOW_FRESH_MIN=<tokens>
// moves the size below which a session is not worth clearing.

/** clear only when the context holds at least this many tokens (GSDT_FLOW_FRESH_MIN) */
const MIN_TOKENS = 100_000
/** steps that need what was just said in the session (the screens answer) */
const KEEP_CONTEXT_STEPS = new Set(['ui-decision', 'done'])
/** `gsdt-flow-next <args>` in a shell command, up to the next separator */
const FLOW_NEXT = /(?:^|[\s;&|(])gsdt-flow-next\s+([^\n;&|)<>]*)/

export const register: Register = on => {
  /** the step the last gsdt-flow-next of the main session named */
  let lastStep: string | undefined
  /** set when a turn was ended for a fresh start: the /gsdt-flow arguments */
  let pending: string | undefined

  on('tool.run', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId !== undefined || 'deny' in ran && ran.deny !== undefined || ran.isError) return ran
    const m = FLOW_NEXT.exec(e.command)
    if (!m) return ran
    const args = (m[1] ?? "").trim().replace(/\s+/g, ' ')
    if (/(^|\s)--(all|json|help)\b/.test(args) || !/^\S/.test(args)) return ran
    const stdout = (ran.result as { stdout?: string } | undefined)?.stdout ?? ''
    const step = /^step=(\S+)/m.exec(stdout)?.[1]
    if (step === undefined) return ran

    const before = lastStep
    lastStep = step
    if (before === undefined || before === step || KEEP_CONTEXT_STEPS.has(step)) return ran
    if ((await $.env.get('GSDT_FLOW_FRESH')) === '0') return ran
    const minRaw = await $.env.get('GSDT_FLOW_FRESH_MIN')
    const min = minRaw !== undefined && /^[0-9]+$/.test(minRaw) ? Number.parseInt(minRaw, 10) : MIN_TOKENS
    const { context } = await $.session.usage()
    if ((context.tokens ?? 0) < min) return ran

    pending = args
    return {
      ...ran,
      isEnd: true,
      context: [
        `gsdt-flow-fresh: the step "${before}" is done. This session is cleared now and /gsdt-flow ${args} ` +
          `starts the step "${step}" in a fresh one. Do nothing more in this turn.`,
      ],
    }
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined || pending === undefined) return done
    const args = pending
    pending = undefined
    if (e.reason !== 'answer') return done // the person stopped it: leave the session as it is
    // Outside the hook: a command can not run inside a hook the turn waits on.
    $.clock.after(1, async () => {
      try {
        $.ui.toast(`gsdt-flow-fresh: fresh session for the next step (/gsdt-flow ${args})`)
        await $.command.run({ command: 'clear' })
        lastStep = undefined
        await $.command.run({ command: 'gsdt-flow', args })
      } catch (err) {
        $.ui.toast(`gsdt-flow-fresh: could not start the next step (${String(err)}); type /clear, then /gsdt-flow ${args}`)
      }
    })
    return done
  })
}
