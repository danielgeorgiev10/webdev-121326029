# Defence notes

<!-- Exercise 5 writes this, before the defence, while the project is fresh.
     These are your own answers, in your own words. The question bank is on the course
     site under Resources → The defence. The committee will not ask whether an agent
     wrote the code; everyone in the room knows it did, and the course required it.
     It will ask whether the system is yours. -->

## What it does

StudyGroups helps university students find open study groups, join or receive invitations to groups, and schedule physical meetings for owned groups. A signed-in student can also ask the Study Assistant about open groups and upcoming meetings; the assistant answers only from authorized application records.

Demo: sign in, open My Groups or Upcoming Meetings, create or join a group, accept an invitation if available, schedule a meeting as owner, and submit a question on the Study Assistant page.

## The three files I will open

<!-- Pick them now, not on the day. One should show a rule being enforced,
     one should show a boundary between layers, one is yours to choose. -->

1. `src/services/groupService.js`, because it shows ownership and capacity rules being enforced outside Express.
2. `src/services/studyAssistantService.js`, because it shows the model/MCP boundary and verifies that selected IDs came from authorized tool results.
3. `mcp-server/projectTools.js`, because it shows that MCP calls authenticate first and delegate to the same services used by HTTP.

## Decisions I can defend

<!-- One paragraph each: what I chose, what I rejected, and what would change my mind.
     "The agent chose it" is not an answer. -->

- Stack: I chose Node.js with Express, PostgreSQL, and plain HTML/CSS/JavaScript because it matches the course constraints and keeps the deployed application understandable. I rejected a frontend framework and ORMs to avoid unneeded build and abstraction cost.
- Where the rules live: Business rules belong in `src/services/`. HTTP routes only authenticate and map service errors to status codes, and only `src/data/` contains SQL. I rejected putting authorization in MCP or route code because the MCP server must not become a second source of truth.
- Authentication and authorization: Sessions are resolved through `authService.authorize`, and protected routes use `requireAuth`. Group ownership is checked in group/meeting services. I rejected trusting client-supplied owner or target-user IDs; the current user comes from the session and the affected data is constrained by service/data queries.
- The model, and why that one: Google Gemini is used through a server-side client. I rejected calling Gemini from the browser because it would expose a key and bypass authorization. The app sends a signed-in student's question and authorized tool records, then requires the model to choose IDs returned by tools.
- What the MCP server exposes, and what it deliberately does not: It exposes open-group search, signed-in my-groups, and upcoming meetings tools. It deliberately exposes no create, invite, accept, decline, or meeting-edit operations.
- The database shape: Study groups, users, memberships, courses, and meetings are separate relations. Membership status distinguishes active, pending, and declined records. I rejected storing member lists as arrays because the membership relation is queryable and enforces the capacity and invitation rules more clearly.

## How I know it works

- Acceptance tests in `test/slice1.test.js`, `test/slice2.test.js`, `test/groupFeatures.test.js`, and `test/ownedGroups.test.js` prove the meeting and owned-group slices. MCP tests prove authentication and service delegation.
- `test/studyAssistant.test.js` proves fake-model tool use, timeout/key fallbacks, question validation, and rejection of IDs invented by the model.
- `test/mcpProjectTools.test.js` includes the R5 MCP input regression test. It passed 7/7 after the fix.
- Coverage is intended to enforce 100% service-line/branch/function coverage and 80% overall, but no coverage number is claimed here unless the command was actually run successfully in this session.
- Manual evidence is recorded in `READINESS.md`, including live health, login, request waterfall, security basics, and the Groups and Assistant UI states.

## What is wrong with it

1. Registration is not implemented. Google sign-in is available only for accounts explicitly linked from Account settings after local-password sign-in.
2. Edit Group and Edit Meeting screens are absent.
3. Login has no submit-loading/disabled state, so repeated submissions remain possible.
4. I have no confirmed successful live Gemini call or measured token/cost result.
5. CI and database integration status must be checked again before the defence; a previous readiness review showed failures in the CI environment.
6. Browser/UI evidence is incomplete for every data-changing screen and is not a substitute for automated tests.

## The thing in this repository I did not write and cannot explain

I did not write and could not fully explain every generated line, but I have traced the project end to end. The hardest area to explain without looking is the PostgreSQL transaction code in `src/data/groupRepo.js`, especially lock ordering and concurrent membership changes. Before the defence I will work through `BEGIN`, `FOR UPDATE`, capacity count, insert/update, and `COMMIT/ROLLBACK` for join and accept.
