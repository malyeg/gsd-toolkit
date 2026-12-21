// src/film-run.ts — the runner of `gsdt-film run` (docs/plan-film.md §3), a sibling of
// src/ui-check.ts: it plays the film file in the PROJECT's Playwright (library API only), records
// each scene, refuses a bad take by reading the page (F1–F8), and puts the videos together with
// ffmpeg. gsdt-film run (src/commands/film.ts) has checked everything before it calls this: the
// lint passed, the app is on this machine, ffmpeg and ffprobe are on PATH.
//
// The one seam: `runFilm(job)` gets a `FilmJob` (src/film.ts) and returns the exit code — 0 every
// scene filmed, 1 a scene was left out, 3 could not run (it prints `reason=<word>` on stderr as
// gsdt-film does: no-playwright, seed, …). It writes `job.resultFile` with `filmResultWrite` only
// (every line redacted with the film's `{env:…}` secrets, `filmSecrets(job.film, job.env)`) and
// the videos to `job.videos`. Tests swap it with GSD_FILM_RUNNER.
//
// Not built yet: this body says so and stops with exit 3.
import type { FilmJob } from './film.ts';
import { err } from './stdio.ts';

export async function runFilm(job: FilmJob): Promise<number> {
  err(`✖ gsdt-film run: the film could not run — reason=no-runner: the browser runner is not built yet (phase ${job.n})\n`);
  return 3;
}
