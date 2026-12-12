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
