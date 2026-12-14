# Adversarial review

## Context

No partner repository was available in this session, so this is a solo, adversarial review of my own `StudyGroups` project. I reviewed the MCP tool boundary, model feature, authorization rules, database transaction code, and browser UI.

## Findings

| ID | Surface | Finding | Verdict | Evidence |
|---|---|---|---|---|
| R1 | MCP / authorization | `search_open_groups` called `course.trim()` or `name.trim()` before validating types. A numeric or object argument produced `TypeError: course.trim is not a function` instead of a controlled MCP error and could bypass the intended input contract. | потвърден, fixed | `mcp-server/projectTools.js` search handler; reproduced with `test/mcpProjectTools.test.js` before the fix. |
| R2 | Authorization | Meeting creation is enforced twice: the HTTP route requires authentication, and `meetingService.createMeeting` verifies `group.owner_id === userId` before insertion. | False positive | `src/routes/meetings.js`, `src/services/meetingService.js:8-60`; the apparent missing ownership check in the route is not a gap because the service owns the rule. |
| R3 | Authorization | Invitation and invitation acceptance operations use the signed-in `userId`, so they do not accept a different student's ID from the request body. Owner-only invitation logic is also explicit in `inviteStudent`. | Confirmed | `src/services/groupService.js:94-129`, `src/routes/groups.js:72-104`; `acceptInvitation` loads the pending membership for `userId` in `src/data/groupRepo.js:260-332`. |
| R4 | Model / MCP | The Study Assistant receives the user's question and authorized tool records, but it is re-checked: the model may select only IDs placed in `recordsById` by the tool handlers, and private owner fields are removed by `toDisplayedRecord`. | Confirmed | `src/services/studyAssistantService.js:33-156` and `test/studyAssistant.test.js:1-88`; a successful provider call is not claimed in the evidence. |
| R5 | UI / accessibility | Login submits the password on every repeated press and has no submit-loading, disabled, or progress state. This permits duplicate login requests and gives weak feedback for slow networks. | Confirmed | `public/js/login.js:1-29`; `public/login.html:18-30`. |
| R6 | UI / spec | The repository does not implement Google sign-in or the Registration and edit screens named in `SPEC.md`. This is a product-scope gap, not an authorization bypass. | Confirmed gap | `SPEC.md` Auth/UI sections; `src/routes/auth.js`; existing files in `public/`. |

## Precision per pass

- Pass 1 — MCP boundary: 2 findings were real (`R1`, `R3` as a confirmation), 0 false positives, 0 unresolved.
- Pass 2 — Model and third-party boundary: 2 findings were real or meaningfully confirmed (`R4`, one authentication gap), 1 false positive (`R2`), 0 unsure.
- Pass 3 — Authorization and database: 2 items were real confirmations (`R3`, capacity locking), 1 false positive (`R2`), 0 unsure.
- Pass 4 — UI and accessibility: 2 findings were real (`R5`, `R6`), 0 false positives, 0 unsure.

## What no agent found

No agent found a confirmed race in join or invitation acceptance. The join and accept transactions lock the group row and count active memberships before updating status in `src/data/groupRepo.js:112-176` and `src/data/groupRepo.js:260-332`. They also have shared service rules for HTTP and MCP. This should not be described as proof that every rare database failure is handled.

## Replies to this review

- **R1 fixed:** I first committed `test(R5)` with a failing test that passes a numeric `course`, observed `course.trim is not a function`, and then committed `fix(R5)` that validates both search fields as strings before calling the service. Verified by `node --test test/mcpProjectTools.test.js`: 7/7 passed.
- **R2 disputed:** It is a false positive. Ownership is deliberately enforced in the service, after the route authenticates the request, rather than being duplicated in the transport route.
- **R3 accepted:** The owner-only invitation rule and user-scoped accept/decline behavior remain in place; no extra fix was needed.
- **R4 accepted:** The data-grounding and fallback behavior are sufficient for this exercise, but a successful live Gemini response was not measured.
- **R5 accepted but not fixed:** The login UI remains vulnerable to duplicate submissions. A fix needs a disabled/loading state and tests, and will be done in a separate UI change.
- **R6 accepted:** Registration, Google sign-in, edit group, and edit meeting remain outside the implemented slice and are now explicitly disclosed in `DEFENSE.md`.

