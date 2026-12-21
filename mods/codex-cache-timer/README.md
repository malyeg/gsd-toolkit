# Prompt cache timer for Codex CLI

A footer for the Codex CLI that shows the current model and an estimated
prompt-cache countdown, for example `GPT-5.5  ·  cache ~29:41`.

The countdown starts when the shown thread's cache-read or cache-write count
goes up. A thread that was just opened or resumed shows "waiting for
activity" until the count goes up. "estimated window elapsed" means the chosen
window has passed. It is an estimate: how long the server keeps the cache can
vary.

## Turn it on

```sh
gsdt-setup --cache-timer              # a 30-minute window
gsdt-setup --cache-timer=60           # another window, 1-1440 minutes
```

Setup registers the timer with Codex (`codex mcp add gsdt-cache-timer`),
turns on Codex's footer-provider feature when it is off, and records the
choice. Later runs, and `gsdt-update`, keep it pointing at the installed
toolkit and Node.

Then one step in Codex: restart it, open `/statusline`, choose **Choose a
status line provider**, then **Prompt cache timer**. Choosing the built-in
footer there brings back your usual status items.

## Turn it off

```sh
gsdt-setup --no-cache-timer
```

This removes the registration and is remembered. Pick your footer again in
`/statusline`.

## What it reads

Only the footer state Codex passes to it. It sends no model requests and
reads no files. Setup changes Codex's settings only through the `codex`
command; it never edits `config.toml` itself and never sets your footer choice.

Maintainers, from a checkout: `codex mcp add gsdt-cache-timer -- "$(command -v node)" "$PWD/mods/codex-cache-timer/provider.mjs" [minutes]`.

[OpenAI prompt caching guide](https://developers.openai.com/api/docs/guides/prompt-caching)
