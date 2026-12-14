# StudyGroups readiness

## 1. Live URL and how to verify it

- **Live URL:** https://webdev-121326029.onrender.com
  - How I checked: `node checks/ex4.mjs` checked this URL from `course.json`; the live `/health` endpoint returned HTTP 200.
- **Home page:** `/` redirects to `/login.html` with HTTP 302.
  - How I checked: requested the live root with `curl.exe`; it returned 302 and `Location: https://webdev-121326029.onrender.com/login.html`. The browser showed the Login page and its title.

## 2. Environment variables

| Variable | Required? | Where the real value comes from |
| --- | --- | --- |
| `DATABASE_URL` | Yes; startup stops if missing. | Neon project dashboard → Connect; use a local PostgreSQL URL for local development. |
| `SESSION_SECRET` | Yes; startup stops if missing. | Generate a random value, for example `openssl rand -hex 32`; set it in the hosting provider's secret settings. |
| `PORT` | No; defaults to `3000`. | Supplied by the hosting provider in production. |
| `NODE_ENV` | No; controls the secure-cookie flag. | Set to `production` by the deployment runtime; use `development` locally. |
| `MCP_TOKEN` | Optional for HTTP; project MCP tools need a valid signed-in session token. | A valid session ID from the app; do not commit it. |
| `GEMINI_API_KEY` | No; the regular group and meeting pages remain available without it. | Google AI Studio; store it only in the hosting provider's secret settings. |
| `MODEL_NAME` | No; defaults to `gemini-2.5-flash`. | Optional Google model identifier; set it only when intentionally changing the configured model. |

How I checked: compared `.env.example` with environment reads in `src/config.js`, `src/server.js`, `src/data/db.js`, `src/routes/auth.js`, `src/services/modelClient.js`, and `mcp-server/server.js`. Ran `npm start` with a harmless placeholder `DATABASE_URL` and an empty `SESSION_SECRET`; startup stopped with `missing SESSION_SECRET: see .env.example`. A local `.env` exists for another exercise; `git ls-files -- .env` is empty and `.gitignore` excludes it. I did not read or modify it.

## 3. What happens when things fail

| Failure | What the user sees | What the app does |
| --- | --- | --- |
| Required startup configuration is missing | A terminal error naming the missing variable. | Exits before listening; it does not start with a missing `DATABASE_URL` or `SESSION_SECRET`. |
| Neon is unavailable | `/health` returns `503 {"status":"error","db":"down"}`. | The health service runs a small database query and reports failure. Other database-backed requests may fail; no general database fallback is implemented. |
| A visitor opens a protected page | The Login page. | Redirects to `/login.html`; unauthenticated API requests return 401. |
| The path is unknown | A short `{"error":"Not found"}` response. | Returns 404. |
| The request contains malformed JSON | “The request could not be read.” | Returns 400; the stack trace is not included in the response. |
| An unexpected server error occurs | “An unexpected error occurred.” | Returns 500 and logs the full error on the server. |
| Gemini is missing, slow, rate-limited, or unavailable | The Assistant displays a readable error and points to the regular Groups and Upcoming Meetings pages. | Returns a 503 from the Assistant endpoint; it does not produce a model answer when the provider fails. |

How I checked: `node --test test/health.test.js` passed 8/8 tests, including database-up/down, 404, malformed JSON, and unexpected errors. The live `/health` returned 200 during this check. Inspected `src/services/modelClient.js`, `src/services/studyAssistantService.js`, and the Assistant error handler; a provider failure was not triggered against the live service.

## 4. Four states of one screen

The Groups list defines these four states in `public/js/groups.js`:

- **Loading:** “Loading open groups...” is inserted before the request.
- **Empty:** “No open groups found” with a suggestion to change the search or create a group.
- **Error:** “Could not load groups” with a readable message.
- **Success:** group cards with course, capacity, and available places.

How I checked: on the signed-in live Groups page, loaded actual group results, searched for a deliberately nonexistent course/group, delayed the read-only list request to capture Loading, and intercepted a browser request with a controlled 503 to capture Error. The 503 is a UI simulation, not evidence that the production API failed. See the screenshots linked in `docs/UI.md`.

## 5. Request waterfall

For the live Login screen, one browser measurement showed:

1. `GET /login.html` completed in about 336 ms.
2. `/css/style.css` and `/js/login.js` both started at about 217 ms and took about 115 ms.
3. There was no API request during initial page load. `POST /api/auth/login` starts only after the visitor submits the form.

How I checked: loaded the live Login page in the browser and read its Navigation Timing and Resource Timing entries. These are measurements from one run, not a performance guarantee. The login form is rendered immediately, but it does not show a submit-loading state.

## 6. Security basics checked

- The deployed URL uses HTTPS.
  - How I checked: `course.json` uses the HTTPS Render URL and the browser opened that URL.
- Session cookies are `HttpOnly` and `SameSite=Strict`; the `Secure` flag is enabled when `NODE_ENV=production`.
  - How I checked: inspected the cookie options in `src/routes/auth.js`.
- Login compares the submitted password with the stored bcrypt hash; it does not compare plaintext passwords.
  - How I checked: inspected `src/services/authService.js`, which calls `bcrypt.compare`.
- `.env` is ignored and is not tracked; `.env.example` contains placeholders rather than live credentials.
  - How I checked: `git ls-files -- .env` returned no tracked file and `git check-ignore -v -- .env` matched `.gitignore`. `node checks/ex4.mjs` still reports this item as failed because its check tests whether a local `.env` exists, not whether Git tracks it; I left the file untouched as requested.
- The history search found no long secret-like values; its matches were code references and a test placeholder.
  - How I checked: searched all Git history with the requested secret/password/token/API-key pattern and inspected the matching added lines with values redacted. Matches were `process.env.MCP_TOKEN`, a `test-...` token, and `document.getElementById('password')`; no full values were printed.
- The Assistant sends the student's question and authorized group/meeting records to Gemini when a model request is made. It does not intentionally send the login cookie or account email.
  - How I checked: inspected the request construction and record projection in `src/services/studyAssistantService.js`; no successful provider response was observed, and the uncertain earlier attempt is disclosed in Section 8.

## 7. Known gaps, ranked by risk

1. **CI is red.** The latest run for commit `c9304c4` passed the MCP job but failed `spec`, `test`, and `coverage`. The spec check reports six acceptance statements without `AC-n` IDs and requires Google client variables that the application code does not read. Database integration tests in CI fail to connect (`ECONNREFUSED`); a model timeout test also failed.  
   How I checked: inspected GitHub Actions run [49181374499](https://github.com/danielgeorgiev10/webdev-121326029/actions/runs/49181374499) with `gh run view 49181374499 --log-failed`.
2. **The implemented product does not match all authentication and screen requirements in `SPEC.md`.** The spec says Google sign-in and Registration are available, but the code has a local Login page and no Google OAuth client reads. The spec also names Edit Group and Edit Meeting screens that are not implemented.  
   How I checked: searched the source for `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, inspected `src/routes/auth.js`, `src/app.js`, and the seven existing `public/*.html` files.
3. **The UI audit is partial.** Groups states and Assistant thinking/failure are documented, but create/join/meeting actions were not submitted, and the Assistant failure was simulated in the browser rather than produced by Gemini. The keyboard-only Login → read-only Groups search → Sign Out flow was verified.  
   How I checked: reviewed `docs/UI.md` and the saved screenshots; used the keyboard on the live Render app for login, a course filter that returned one group, and sign-out. No data-changing form was submitted.
4. **The model release and cost are not confirmed.** `SPEC.md` names Gemini 3 Flash Preview, while the implementation defaults to `gemini-2.5-flash`. No successful provider response or token usage was measured, so per-request cost is unknown. One earlier attempt to intercept an Assistant request remained pending; I navigated away and cannot verify whether that request reached the backend or Gemini. No further real model request was made; later screenshots used a browser-local `fetch` stub.  
   How I checked: compared `SPEC.md` with `src/services/modelClient.js`; the initial Assistant page remained on “Thinking...”, and the later browser-local stub displayed a delayed 503 without making a network request.
5. **The Exercise 4 no-`.env` self-check gives a false failure for an ignored local file.** The current `.env` is not committed or tracked, but the check fails because it tests file existence instead of Git tracking.  
   How I checked: inspected `checks/ex4.mjs` and compared its `read('.env') === null` condition with `git ls-files -- .env` and `git check-ignore -v -- .env`. The local file was left untouched.

## 8. Model feature

- **Provider and behavior:** the server-side client calls Google's Gemini `generateContent` API. The model selects authorized group or meeting records; the app builds the displayed answer from those records rather than trusting free-form model facts.
  - How I checked: inspected `src/services/modelClient.js` and `src/services/studyAssistantService.js`.
- **What leaves the app:** the student's question, tool definitions, and authorized records returned by the tools. Group records may include IDs, names, descriptions, course names/codes, and capacity counts; meeting records may include IDs, group names, date/time, and location. A user could include personal information in their own question.
  - How I checked: traced `contents`, tool responses, and `toDisplayedRecord()` in `src/services/studyAssistantService.js`; no live request was made.
- **Cost per request:** not measured; no successful provider call or token usage was available during this review.
  - How I checked: no successful provider response or token usage was observed. I will not invent token counts or a price.
- **When the provider is down:** the endpoint returns a readable 503 error, and the UI directs the student to the ordinary Groups and Upcoming Meetings pages. The app does not return a generated fallback answer.
  - How I checked: inspected the error mapping in `src/services/studyAssistantService.js` and `public/js/assistant.js`; the UI error was demonstrated using a browser-local 503 stub, not a live provider failure.
- **Testing note:** one earlier attempt to intercept the Assistant request stayed pending, so I navigated away. I cannot confirm whether that request reached the app server or Gemini. The later Assistant screenshots use a browser-local `fetch` replacement and did not send a request.
  - How I checked: the page remained on “Thinking...” after the first attempt; the later browser-local stub returned 503 and restored the button. I made no further real Assistant request.

## 9. MCP

- **Project tools:** `search_open_groups`, `list_my_groups`, and `list_upcoming_meetings`.
  - How I checked: inspected `mcp-server/projectTools.js` and the tool table in `SPEC.md`.
- **Who may call them:** a project tool uses `MCP_TOKEN` as a session ID and calls `authService.authorize`; the request then calls the same group/meeting service functions used by the HTTP application. A missing or invalid session is rejected.
  - How I checked: inspected `createProjectToolHandlers()` in `mcp-server/projectTools.js`.
- **Deployment verification:** the MCP protocol/conformance job passed on the latest pushed commit, but this does not prove that a real signed-in user's project-tool call works against production data.
  - How I checked: `gh run view 49181374499 --json jobs --jq '.jobs[] | [.name, .conclusion] | @tsv'` reported `mcp success`; I did not call a live project tool with a user's session token.
