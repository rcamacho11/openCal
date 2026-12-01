# Repository

How we use git and GitHub on openCal: issues, branches, commits and pull requests. Every change follows this order.

1. Open an **issue**.
2. Cut a **branch** from `main` named after the issue.
3. Make small **commits** on it.
4. Open a **pull request** that closes the issue.
5. Merge only when every test box is checked.

Nothing is committed to `main` directly.

## Agents never commit

Only a person commits. AI agents, including Claude and any subagent, never run `git commit`, `git push`, `git merge`, `git rebase`, `git reset` or anything else that writes git history, and never create issues or pull requests on GitHub. This holds even when asked mid-task.

An agent may edit files, run tests, and show `git status` and `git diff`. It then suggests the commit message, branch name, issue text or pull request text, and the person runs the commands.

## Agents are never contributors

No AI agent is ever credited in this repo: not Claude, Codex, Gemini, Grok, Copilot or any other. That means no `Co-Authored-By` trailers, no "Generated with" lines in commits, issues or pull requests, and no agent name as a commit author or committer. GitHub turns these into contributors on the repo page.

Agents leave every attribution line out of the text they suggest. If one slips into a commit, rewrite that commit before it is merged.

## Issues

The title is `<Module>: <short description>`, under 8 words, with no period. Use at most two modules, joined with `/`, for example `API/Frontend`.

Modules: `API`, `Backend`, `Database`, `Frontend`, `Design`, `Docs`, `CI`, `Deploy`, `Security`.

An issue has exactly three sections:

- **Summary.** 2 to 3 short sentences: what is wrong or missing, and why it matters.
- **Goal.** A checklist. Each item is one outcome you can check off, with no period.
- **Technical Context.** Bullets naming the real files, functions, endpoints or tables involved, in backticks, each with a few words on why.

```markdown
# Database: Add people and accounts tables

## Summary

The prototype stores calendars in one table with no owner. The data model needs people and accounts so each calendar shows under a person.

## Goal

- [ ] `person`, `account` and `calendar_source` tables exist
- [ ] Deleting a source removes its events
- [ ] Migrations are safe to run twice

## Technical Context

- `backend/opencal/db.py` holds the old single-table `SCHEMA`.
- `docs/database.md` defines the target tables.
- `PRAGMA user_version` will track the schema version.
```

## Branches

```
<issue>_<area>_<one to three words>
```

- `issue` is the issue number.
- `area` is where the change lands: `api`, `backend`, `database`, `frontend`, `design`, `docs`, `ci`, `deploy`, `security`.
- The words describe the problem, lowercase, joined with `_`.

Examples: `3_database_people_tables`, `7_api_sources_crud`, `12_frontend_week_view`.

## Commits

```
<type>: <short description>
```

One sentence at most, lowercase, with no period. Each commit is one small step and leaves `make test` passing.

| Type | Use for |
|---|---|
| `feat` | New behavior |
| `fix` | A bug fix (with its failing test, see [testing.md](testing.md#bugs-test-first)) |
| `hotfix` | An urgent fix to a release |
| `docs` | Docs only |
| `test` | Tests only |
| `refactor` | Code change with no behavior change |
| `build` | Makefile, dependencies, packaging |
| `ci` | CI config |
| `chore` | Anything else, such as `.gitignore` |

Examples: `feat: add people table`, `fix: skip exdate instances`, `docs: add repository guide`.

## Pull requests

A pull request has exactly three sections.

- **Summary.** One bold paragraph of at most 5 sentences, then `Closes #<issue>` on its own line.
- **Changes.** A table with one row for each function, page, component, endpoint, table, migration or config file changed.
- **Test.** Checkboxes for things a reviewer can try: buttons, endpoints, commands and flows.

In the Changes table:

- **Type** is one word: Function, Page, Component, Endpoint, Table, Migration, Config, Test.
- **Name** is the symbol, route or file, in backticks.
- **Lines** is the line range in the file after the change, such as `48-62`. Never a count like `+18`.
- **Change** is one sentence.

```markdown
## Summary

**Adds a retry endpoint for failed jobs. It reruns the job from its saved posting so the user does not have to start over.**

Closes #17

## Changes

| Type | Name | Lines | Change |
| --- | --- | --- | --- |
| Endpoint | `POST /api/jobs/{id}/retry` | 48-62 | New endpoint that reruns a job from its saved posting, 404 if the job is not the caller's and 409 if it did not fail. |
| Test | `test_retry_job` | 1-40 | Covers success, 404 and 409. |

## Test

- [ ] Retry a failed job and see it run again
- [ ] Retry someone else's job and get 404
- [ ] Retry a job that succeeded and get 409
```

The `/ci` and `/mr` commands in Claude Code write issues and pull requests in this format.

## Writing style

Short, plain words. No em dashes: use a comma, a period or parentheses. No extra sections.
