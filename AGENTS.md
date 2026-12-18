# Working in gsd-toolkit

Use a dedicated Git worktree and branch for each writing session in this
repository, including documentation and release work. Keep the primary
checkout for integration. Read-only inspection can happen in any checkout.

1. Before editing, run `git worktree list` and `git status --short --branch`.
   If you already have a worktree reserved for this session, use it.
   Otherwise fetch the intended base and create a new worktree with a
   unique path and branch. For example, for a task based on main, run
   `git fetch origin main` and
   `git worktree add --no-track -b task/my-fix ../gsd-toolkit-my-fix origin/main`.
   Replace `my-fix` with a unique task name.
2. Run edits, builds, tests and commits inside that worktree. Never stash,
   reset, overwrite or clean up another session's work. If you need changes
   from a different session, coordinate the handoff first.
3. Before landing, fetch the latest target branch, integrate any new commits
   in your worktree and retest. Review the diff and stage only your own files
   or hunks. Never force-push the shared branch. If the primary checkout has
   local changes, leave it untouched.
4. Remove only your own worktree, and only once it is clean and its commits
   have landed.
