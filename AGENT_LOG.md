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

## 2026-12-03 · Exercise 3 Planning

- Goal: Define the requirements and plan Slice 2: Create a study meeting, without implementing any code.
- Autonomy: The agent may independently read `SPEC.md`, analyze the existing acceptance criteria, and ask up to five questions about missing refusal cases. It may suggest solutions and HTTP status codes, but it must not modify `SPEC.md`, `AGENT_LOG.md`, or any other files. It must not execute commands or start implementation without my explicit approval.
- Checkpoints:
    - I review the questions and answers about refusal cases before approving new acceptance criteria.
    - I approve the Slice 2 acceptance criteria before they are added to `SPEC.md`.
    - I review the implementation plan before authorizing any code changes.
    - I explicitly approve each individual implementation step.
    - I review the diff and test results after each step.
    - Existing tests and coverage thresholds must not be changed to hide failures.
- Restrictions: No changes to code, the database, migrations, dependencies, or configuration without prior explicit approval.

### Final reviewed plan — Exercise 3 - Slice 2: Create a Study Meeting

## Goal:
- Implement study meeting creation for group owners.

## Files:
- `src/data/meetingRepo.js` — add `findGroupById(groupId)` and `insertMeeting(...)`.
- `src/services/meetingService.js` — add `createMeeting(userId, data)` containing all business rules and validation.
- `src/routes/meetings.js` — add authenticated `POST /api/meetings`.
- `public/meetings.html` and `public/js/meetings.js` — add the minimal meeting creation form.
- `test/slice2.test.js` — integration tests for AC-14 through AC-17.

## Endpoint: 
- `POST /api/meetings`

Request body: `group_id`, `meeting_at`, `location`.

## HTTP responses:
- `201` — meeting successfully created.
- `400` — missing or invalid input, invalid date/time, or meeting time in the past.
- `401` — unauthenticated request, handled by `requireAuth`.
- `403` — authenticated user is not the group owner.
- `404` — group does not exist.
- `500` — unexpected server error.

## Business logic:
- `meetingService.createMeeting(userId, data)` validates the input, checks the date, verifies that the group exists, checks ownership, and calls the repository to insert the meeting. The service must not access Express `req` or `res`.

## Database: 
- Reuse the existing `meetings` table. No migration is required.

## Tests:
- AC-14 — verify successful creation and all stored field values.
- AC-15 — verify 404 and no database insertion.
- AC-16 — verify 403 and no database insertion.
- AC-17 — verify 400 and no database insertion.

## Implementation steps:
1. Add repository methods.
2. Implement service validation and business rules.
3. Add the authenticated API endpoint.
4. Add the minimal form to the existing meetings page.
5. Add integration tests and verify database state.

## Changed during review:
- Kept business rules in the service layer instead of the route.
- Clarified the distinction between 401 and 403.
- Removed unrequested UI behavior and unnecessary migration work.
- Added explicit input and date validation.
- Required database assertions for successful and rejected requests.
- Restricted the UI changes to the existing meetings page.

## 2026-12-05 · Slice 2 Step 4 Blocker: Missing Groups API Endpoint

- Goal: Implement frontend form for creating a study meeting on the upcoming meetings page.
- Context: Slice 2, Step 4 – Frontend UI Integration.
- Blocker: No existing API endpoint provides the authenticated user's owned study groups, preventing population of the group selector in the meeting creation form.
- Existing relevant endpoints:
  - `POST /api/auth/login`
  - `POST /api/auth/logout`
  - `GET /api/meetings/upcoming`
  - `POST /api/meetings`
- Decision: Pause Step 4 and introduce an intermediate backend task to implement an authenticated endpoint that returns only groups owned by the current user.
- Code changes: None. No code changes have been made during the blocker investigation.

## 2026-12-12 · Exercise 3 Data Layer

- Goal: Begin the Exercise 3 group feature by adding the group description schema change and repository operations.
- Delegated: None; Copilot worked directly.
- Checkpoints: Added `migrations/002_group_features.sql`, updated `src/data/schema.sql`, and started group operations in `src/data/groupRepo.js`.
- Went wrong: This session ended before the complete feature or its checks were finished; implementation and verification continued in a later Copilot session.
- Changed by hand: No manual follow-up was recorded for this session.

## 2026-12-12 · Exercise 3 Full Feature

- Goal: Complete AC-1 through AC-10, add the three authenticated StudyGroups MCP tools, and implement the data-grounded Study Assistant.
- Delegated: None; Copilot worked directly through individually approved implementation steps.
- Checkpoints: Added group create/search/join and invitation workflows with database-backed tests; added responsive group, invitation and details screens; connected the project MCP tools to existing services and authorized them through `MCP_TOKEN`; implemented a server-side Gemini client with timeout, explicit failure messages, and fake-client tests; added meeting creation and meeting-list UI to group details; completed AC traceability.
- Data handling: The model can only call read-only project tools. Its selected record IDs are checked against tool results, and displayed fields are allowlisted from those results. No real provider requests were made during tests.
- Database: Applied the existing additive `002_group_features.sql` migration to the local database with explicit approval; no destructive database operations or new migrations.
- Verification: `node checks/ex3.mjs` passed all 18 checks. No dependencies were installed and the agent created no commits.

## 2026-12-13 · Exercise 4 evidence and readiness

- Goal: Complete the remaining Exercise 4 readiness evidence and resolve the outstanding Exercise 2 acceptance-criteria check.
- Delegated: None; Copilot worked directly. A disposable test account was used in the shared Render browser; credentials were entered there and were not copied into chat or logs.
- Checkpoints: Completed the UI evidence and readiness notes; verified the keyboard-only Login → read-only Groups search → Sign Out flow. `node checks/ex2.mjs` passed 32/32. `node checks/ex4.mjs` passed 33/34; the remaining failure is the known local `.env` existence false positive.
- Went wrong: No false claim about the Render deployment was found in the reviewed Copilot work. The reported live `/health` 200 and `/` 302 were confirmed by later checks. The Exercise 4 checker still treats an ignored local `.env` as committed; the file was left untouched.
- Changed by hand: Added UI spacing/type tokens and visible focus styling, recorded the readiness and UI evidence, and moved the owned-groups supporting API requirement outside the acceptance-criteria section. No tests or check thresholds were weakened.

## 2026-12-14 · Exercise 5 adversarial review

- Goal: Complete the Exercise 5 review, defence notes, MCP test-first fix, and usage/log evidence.
- Delegated: None; Copilot worked directly. No partner repository was available, so the review covered this repository as a solo adversarial review.
- Checkpoints: Reviewed MCP authorization, model data grounding, meeting authorization, database locking, and UI/accessibility. Added `REVIEW.md` and completed `DEFENSE.md`; `node checks/ex5.mjs` passed 16/16. The targeted MCP test passed 7/7. Copilot telemetry for this session recorded 22 model requests, 1,085,420 input tokens, 8,729 output tokens, 939,008 cache-read tokens, and 2.839578 AIU.
- Went wrong: The review found that `search_open_groups` called `.trim()` before checking whether `course` or `name` was a string. A numeric argument therefore produced an uncontrolled `TypeError` instead of a controlled MCP validation error.
- Changed by hand: Copilot first added and committed a failing `test(R5)` MCP type test, then added and committed the `fix(R5)` string validation. Copilot also added and committed `REVIEW.md` and the completed `DEFENSE.md`. No dependency, database, migration, secret, route, or authorization rule change was made.
