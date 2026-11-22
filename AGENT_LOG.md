# Agent log

One entry per agent session, newest at the bottom. Be honest: what went wrong is the useful part.

<!-- Copy this block for each session:

## YYYY-MM-DD · <short title>
- Goal:
- Delegated:
- Checkpoints:
- Went wrong:
- Changed by hand:

-->

## 2026-11-03 · Build and test MCP lecture server

- Goal: Build an MCP server that provides tools to find a lecture by number and list all lectures.
- Delegated: Asked Gemini CLI to use the MCP tools to retrieve lecture information.
- Checkpoints: Tested `initialize`, `tools/list`, `tools/call`, error handling, and verified that all 12 checks passed.
- Went wrong: Initially, the server had an issue with `lecture.topics.join()` because topics could be a string instead of an array. The checker also failed to launch `npm` directly on Windows (`spawn npm ENOENT`).
- Changed by hand: Updated the topics handling to support both strings and arrays, improved the `find_lecture` description, added the npm start script, and ran the checker through `cmd.exe /c` on Windows.

## 2026-11-22 · Build and verify StudyGroups Slice 1

- Goal: Implement and verify Slice 1 of StudyGroups, including authentication, the Upcoming Meetings page, and displaying future meetings from PostgreSQL.
- Delegated: Asked Gemini CLI to implement the backend, frontend, authentication middleware, and automated tests for AC-11, AC-12, and AC-13.
- Checkpoints: Verified login with the seeded account, confirmed that upcoming meetings were loaded from PostgreSQL, deleted a meeting directly from the database and confirmed it disappeared after reloading, restored the deleted meeting, and verified that unauthenticated API requests return HTTP 401. All three Slice 1 automated tests passed.
- Went wrong: The automated tests initially failed because the test process did not load the .env file. Running tests with node --env-file=.env --test test/slice1.test.js fixed this. During manual verification, the unauthenticated meetings API incorrectly returned HTTP 302 instead of HTTP 401 because the middleware checked req.path inside a mounted Express router.
- Changed by hand: Replaced req.path with req.originalUrl in src/middleware/auth.js, reran the API check and confirmed HTTP 401. Restored the deleted seeded meeting in PostgreSQL. Identified the need to clarify the page redirect and API unauthorized response requirements in SPEC.md.