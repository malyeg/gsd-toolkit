import type { Register } from 'claude-code'

// gsdt-flow-fresh — part of gsd-toolkit, installed by gsdt-setup.
//
// /gsdt-flow runs a phase step after step in one session, and each step used to
// start with everything the earlier ones left in the context (often 100–240k
// tokens), re-read on every call. A step needs none of it: it reads its inputs
// from the phase folder, and gsdt-flow-next rebuilds where the phase is.
//
// So: when gsdt-flow-next (run by the main session, not a helper, as the bare call /gsdt-flow makes) names a step
// other than the one before, and the context is already big, the mod ends the
// turn there, then runs /clear and /gsdt-flow <the same arguments>. The new
// session asks gsdt-flow-next again and starts that step fresh.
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
/** the call /gsdt-flow makes, and nothing else: the whole command is `gsdt-flow-next <N> [--ui|--no-ui]`
 *  (a trailing `2>&1` allowed). A command that does more (a `cd`, a pipe, a second command) is someone
 *  looking at a phase, not a session driving it: it never clears. The arguments are the phase and the
 *  flag only, so a redirect never reaches /gsdt-flow. */
const FLOW_NEXT = /^\s*gsdt-flow-next\s+([0-9]+(?:\.[0-9]+)*(?:\s+--(?:no-)?ui)?)(?:\s+2>&1)?\s*$/

export const register: Register = on => {
  /** the step the last gsdt-flow-next of the main session named */
  let lastStep: string | undefined
  /** set when a turn was ended for a fresh start or a model switch */
  let pending: { args: string; clear: boolean; model?: string } | undefined

  on('tool.run', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId !== undefined || 'deny' in ran && ran.deny !== undefined || ran.isError) return ran
    const m = FLOW_NEXT.exec(e.command)
    if (!m) return ran
    const args = (m[1] ?? '').trim().replace(/\s+/g, ' ')
    const stdout = (ran.result as { stdout?: string } | undefined)?.stdout ?? ''
    const step = /^step=(\S+)/m.exec(stdout)?.[1]
    if (step === undefined) return ran

    const before = lastStep
    lastStep = step
    const model = await execModel(step, before)
    const clear = await freshWanted(step, before)
    if (!clear && model === undefined) return ran

    pending = { args, clear, model }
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

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined || pending === undefined) return done
    const { args, clear, model } = pending
    pending = undefined
    if (e.reason !== 'answer') return done // the person stopped it: leave the session as it is
    const by = [clear ? '/clear' : '', model !== undefined ? `/model ${model}` : '', `/gsdt-flow ${args}`].filter(Boolean).join(', then ')
    // Outside the hook: a command can not run inside a hook the turn waits on.
    $.clock.after(1, async () => {
      try {
        $.ui.toast(`gsdt-flow-fresh: ${by}`)
        if (clear) {
          await $.command.run({ command: 'clear' })
          lastStep = undefined
        }
        if (model !== undefined) await $.command.run({ command: 'model', args: model })
        await $.command.run({ command: 'gsdt-flow', args })
      } catch (err) {
        $.ui.toast(`gsdt-flow-fresh: could not start the next step (${String(err)}); type ${by}`)
      }
    })
    return done
  })
}
