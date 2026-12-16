# Study groups

<!-- Exercise 2. Write the non-goals first. Every acceptance criterion must be checkable in under a minute.
     Keep these headings exactly as they are: the self-checks look for them by name.
     The full target is on the course site under Resources → The course project. -->

## Project option
Study groups.

## Goals
- A student can create a study group for a specific course, set a group name, description and maximum number of members.
- A student can invite other students to join a group. Invited students can view invitations on a dedicated "My Invitations" page and accept or decline them.
- A student can browse, search and filter open study groups by course and group name, and join groups that have available places.
- A group owner can edit group details, manage the group membership and schedule study meetings by specifying the date, time and physical location.
- A student can view all upcoming meetings from every group they are a member of.
- The system prevents students from joining a group or accepting an invitation when the group has reached its maximum member capacity.

## Non-goals
- No online meetings: study meetings will take place at physical locations only. No video conferencing or virtual classrooms.
- No chat system: users cannot send private messages or communicate through an in-app chat.
- No file sharing: users cannot upload, download, or share study materials through the platform.
- No notifications: The application will not implement email, push, or in-app notifications. No visual indicators, badges, counters, or pop-up messages will be displayed for pending invitations. Users must visit the "My Invitations" page to check their invitations.
- No grading system: the platform will not include tests, grades, or academic performance tracking.
- No mobile app: the platform will be a responsive web application accessible through mobile browsers. No native mobile app or PWA installation features.
- No meeting RSVP: users cannot register, reserve seats, or confirm attendance for individual study meetings.
- No payments: all study groups and meetings will be free.
- No meeting capacity management: The system will not define or enforce participant limits for individual study meetings. It will not track attendance or require members to register for meetings.
- No map integration: Meeting locations will be entered and displayed as plain text. The application will not use map services, geolocation, or address verification.

## Constraints
- Node.js with Express for the backend, PostgreSQL for the database, and HTML, CSS and JavaScript for the frontend.
- Passwords must always be stored as secure hashes, never as readable text.
- Each study group must belong to one course and have one owner.
- Each group must have a maximum member capacity defined by its owner.
- A group cannot have more active members than its maximum capacity.
- Group membership must be managed through a separate membership relationship between users and groups.
- Each study meeting must belong to one study group and include a date, time and physical location.
- The application must use responsive web design and support desktop and mobile browsers.

## The model feature
<!-- Which model, which modality, and what it does for a user.
     Name three things or the check fails: the input it receives, the output it produces,
     and what happens when the model is slow, rate-limited or wrong. -->
- Model: Gemini 3.5 Flash-Lite, called only from a server-side service. The model must not access the database directly.
- Input: The signed-in student's natural-language question about available study groups or upcoming meetings. Only information the student is authorized to access may be provided.
- Output:  A concise answer containing relevant open study groups or upcoming meetings, based on information returned by the application's MCP tools.
- When it fails: If the API key is missing, the request times out, the rate limit is reached, or the model returns an error, the application displays a clear error message and the student can use the regular group and meeting pages. No project data is changed by the model feature.

## Auth
<!-- Local sign-in plus at least one provider. Say how an account signing in both ways stays one account. -->
- Local: Students can register and sign in using an e-mail address and password. Passwords are stored as bcrypt hashes, never as plain text.
- Provider: Students can sign in with a previously linked Google account using the server-side OAuth 2.0 authorization-code flow with PKCE.
- Linking: A student must sign in with their local password and explicitly choose "Link Google account" in Account settings. Google accounts are identified by Google's unique subject ID, never by e-mail address alone; linking does not create accounts or automatically merge profiles.

## MCP tools
<!-- At least three tools your own MCP server exposes over this project's data.
     Each tool calls the same service functions the HTTP API calls, so the same rules apply.
     A description shorter than 20 characters is not a description. -->
| Tool | What it does | Who may call it |
| search_open_groups | Searches open study groups by course or group name and returns matching groups with available member capacity. Use this tool when a student asks to find or discover available study groups. Search parameters are optional individually, but at least one must be provided. | Any signed-in student |
| list_my_groups | Returns the study groups in which the currently signed-in student is an active member. Use this tool when a student asks about their groups or group memberships. | Any signed-in student |
| list_upcoming_meetings | Returns upcoming meetings from groups the currently signed-in student belongs to, including date, time and physical location. Use this tool directly when a student asks about their next or upcoming meetings. | Any signed-in student |

## UI
<!-- Stack, and the three or more screens. The graded checklist lives in docs/UI.md. -->

- Technologies: HTML, CSS and JavaScript for the frontend; Node.js and Express for the backend; PostgreSQL for persistent data storage.
- The application must use responsive web design and work in desktop and mobile browsers.
- Navigation: The application uses a persistent top navigation bar (navbar) to access the main screens.
- Study Assistant: The Study Assistant is a separate page accessible through the main navigation bar, not a floating chat widget.
- Mobile layout: On small screens, the groups list must display groups as cards instead of a table with horizontal scrolling.
- Screens:
     - Login
     - Account settings for linking a Google account
     - Registration
     - Groups list with search and filtering
    -  Create group
     - Edit group
     - Group details with members and upcoming meetings
     - My Groups
     - My Invitations, with Accept and Decline actions
     - Upcoming Meetings
     - Create and edit meeting
     - Study Assistant, where students can ask questions about open groups and upcoming meetings

## Architecture

The request and response lifecycle for creating a study meeting spans the Express backend and the browser frontend, structured as follows:

### Request Path (Server)
1. **Authentication Middleware (`src/middleware/auth.js`, `requireAuth`)**: Intercepts incoming requests to `/api/meetings`. It reads the `sessionId` cookie, calls `authService.authorize(sessionId)`, and populates `req.user` with the active session. If unauthenticated, it returns HTTP `401 Unauthorized` for API routes.
2. **Route Handler (`src/routes/meetings.js`, `POST /`)**: Receives the authenticated request, extracts `req.user.user_id`, and delegates execution to `meetingService.createMeeting(userId, req.body)`. It maps service error status codes (`400`, `403`, `404`) to HTTP responses, returning `201 Created` with the created meeting JSON on success.
3. **Service Layer (`src/services/meetingService.js`, `createMeeting`)**: Holds all business rules and validations. It validates `group_id` (UUID format), `meeting_at` (non-empty string, valid date, future time), and `location` (non-empty trimmed string). It calls `meetingRepo.findGroupById(group_id)`, verifies group existence (returning 404 if missing), checks group ownership (`group.owner_id === userId`, returning 403 if unauthorized), and invokes `meetingRepo.insertMeeting()`.
4. **Data Access Layer (`src/data/meetingRepo.js`, `findGroupById`, `insertMeeting`)**: Executes parameterized SQL queries against PostgreSQL via `src/data/db.js` to fetch study group records and insert new meeting records into the `meetings` table.

### Response Path (Browser)
5. **HTML View (`public/meetings.html`)**: Serves the Upcoming Meetings page, containing the persistent top navigation bar, the meeting creation form card (`#createMeetingForm`) with a group selector (`#groupSelect`), date/time picker (`#meetingAtInput`), location input (`#locationInput`), submit button (`#submitMeetingBtn`), and the meetings grid container (`#meetingsContainer`).
6. **State & DOM Update Logic (`public/js/meetings.js`, `loadOwnedGroups`, `renderOwnedGroups`)**: On page load, `loadOwnedGroups()` fetches `GET /api/groups/owned`. `renderOwnedGroups()` populates the group selector with groups owned by the student or disables the form if no owned groups exist.
7. **REST Request Dispatcher (`public/js/meetings.js`, form `submit` event listener)**: Intercepts form submission, converts `datetime-local` input to an ISO 8601 UTC string via `toISOString()`, disables the submit button to prevent duplicate submissions, and sends `POST /api/meetings` with `group_id`, `meeting_at`, and `location` in JSON format.
8. **List Refresh (`public/js/meetings.js`, `loadMeetings`, `loadOwnedGroups`)**: Upon receiving HTTP `201 Created`, the script displays a success alert, resets the form, and re-invokes `loadOwnedGroups()` and `loadMeetings()` to refresh both the group selector state and the upcoming meetings grid (`#meetingsContainer`).

### Layer Separation Note
While the backend strictly separates transport routing (`src/routes/meetings.js`), business logic (`src/services/meetingService.js`), and database access (`src/data/meetingRepo.js`), the frontend implementation in `public/js/meetings.js` combines UI/state/DOM manipulation logic and direct `fetch()` REST API requests into a single file, with no separate frontend API module. This coupling is currently retained because the application frontend is lightweight and scope-limited; introducing a separate frontend API abstraction for this single page would add unnecessary files and complexity without sufficient benefit at this stage.

### Screen Rendering Decisions
Express serves static HTML shells; the browser renders the pages and JavaScript inserts API results. The table covers every screen named in the UI section, including screens that are not implemented.

| Screen | Where it renders | Why | While data travels |
| --- | --- | --- | --- |
| Login | Browser (`public/login.html` and `public/js/login.js`) | The password form and Google sign-in entry point are available immediately. | Password submission sends `POST /api/auth/login`; Google sign-in starts at `/api/auth/google`. Errors appear inline after a redirect. |
| Account settings | Browser (`public/account.html` and `public/js/account.js`) | Linking requires an existing authenticated local account and an explicit action. | The page checks link status and starts the server-side OAuth flow only after the student selects "Link Google account". |
| Registration | Not implemented | No registration page or route exists, so there is no rendering choice yet. | No registration screen or loading state is available. |
| Groups list with search and filtering | Browser (`public/groups.html` and `public/js/groups.js`) | Search results update through `fetch()` without rendering the list on the server. | “Loading open groups...” appears before results; the browser then shows group cards, an empty state, or an error. |
| Create group | Browser, as a form on `public/groups.html` | Creating a group is part of the same task as finding groups, so it shares that page rather than adding a separate route. | The button changes to “Creating...” and is disabled. Success navigates to Group Details; failure appears inline. |
| Edit group | Not implemented | There is no edit-group screen or route. | No edit screen or loading state is available. |
| Group details with members and upcoming meetings | Browser (`public/group-details.html` and `public/js/group-details.js`) | Group details and meetings arrive from separate API requests and can be displayed as each request completes. | The page shows “Loading group details...” and “Loading this group's meetings...” before replacing each with its result, empty state, or error. |
| My Groups | Browser (`public/my-groups.html` and `public/js/my-groups.js`) | Membership data is specific to the signed-in student and is fetched after the HTML arrives. | “Loading your groups...” appears before the cards, empty state, or error. |
| My Invitations | Browser (`public/invitations.html` and `public/js/invitations.js`) | Invitations are private to the signed-in student and are fetched after the HTML arrives. | “Loading invitations...” appears before invitation cards, an empty state, or an error. |
| Upcoming Meetings | Browser (`public/meetings.html` and `public/js/meetings.js`) | The meeting list and owned-group selector are fetched after the page arrives and can refresh without a full-page render. | “Loading upcoming meetings...” and “Loading your groups...” appear before the meeting list and selector are populated. |
| Create and edit meeting | Create is a browser form on Upcoming Meetings and Group Details; edit is not implemented. | Creating is kept next to the relevant group/list context. No edit-meeting screen or route exists. | The create button changes to “Scheduling...”; success is announced and the meeting list refreshes. Errors appear in the form. There is no edit loading state. |
| Study Assistant | Browser (`public/assistant.html` and `public/js/assistant.js`) | The question form is useful immediately; the request only starts after the student asks a question. | On submit, the status says “Checking your groups and meetings...” and the button says “Thinking...”; the browser then shows the answer and verified records or an error. |

How I checked: inspected the listed HTML and JavaScript files, measured the live Login request waterfall, and used a signed-in browser session to inspect the existing screens. The four Groups states are captured in `docs/UI.md`; its error state uses a controlled browser-side 503. The registration and edit screens are absent, and states on other pages were not exhaustively audited. See `READINESS.md` for the remaining gaps.

## Supporting API Requirement: Owned Groups

To support meeting creation, the application requires an endpoint to retrieve groups owned by the authenticated student.
- **Endpoint**: `GET /api/groups/owned`
- **Authentication**: Required. Unauthenticated requests must return `401 Unauthorized`.
- **Behavior**: Returns a JSON array of study groups where the `owner_id` matches the authenticated user ID.
- **Response fields**: `id`, `name`, `course_id`.
- **Empty state**: Returns an empty array `[]` with status `200 OK` if the user owns no groups.

## Acceptance criteria
<!-- Every criterion carries an id. A test proves it by naming that id in its title, for example
     test('AC-3 a booking that overlaps another is refused with 409', ...).
     Say who acts, what they see, and what must be true in the database. -->

- [AC-1] A signed-in student who opens the "Create Group" page, enters a group name, description, course and maximum member capacity, and submits the form sees the new group on the group details page.

- [AC-2] A student who opens the groups list and searches by a course or group name sees only open groups matching the entered search criteria.

- [AC-3] A student who opens an open group with available places and clicks "Join" sees the group in their list of joined groups.

- [AC-4] A student who opens a group that has reached its maximum member capacity cannot join it and sees a message explaining that the group is full.

- [AC-5] A group owner who opens the group details page, enters another student's details in the invitation form and sends an invitation sees that the invitation has been sent.

- [AC-6] An invited student who opens the "My Invitations" page sees the pending invitation with the group name and can accept it.

- [AC-7] An invited student who clicks "Decline" on an invitation on the "My Invitations" page no longer sees that invitation in the pending invitations list.

- [AC-8] An invited student who accepts an invitation to a group that has reached its maximum member capacity sees an error message and is not added to the group.

- [AC-9] A group owner who opens the group details page, enters a meeting date, time and physical location, and submits the form sees the new meeting in the group's meeting list.

- [AC-10] A group member who opens the upcoming meetings page sees the upcoming meetings from all groups they belong to, with each meeting's group name, date, time and physical location.

### Slice 1: sign-in and the upcoming meetings list

- [AC-11] A visitor who opens the upcoming meetings page without signing in is redirected to the login page.

- [AC-12] A student who signs in with a valid seeded account and opens the upcoming meetings page sees all seeded upcoming meetings belonging to their groups, with each meeting's group name, date, time and physical location.

- [AC-13] When a seeded upcoming meeting is deleted from the database and the student reloads the upcoming meetings page, that meeting no longer appears in the list.

### Slice 2: Create a study meeting

- [AC-14] A group owner can create a meeting for a group they own by providing a future date and time and a physical location.

- [AC-15] A meeting cannot be created for a group that does not exist; the request is refused with 404.

- [AC-16] A student who is not the group owner cannot create a meeting for that group; the request is refused with 403.

- [AC-17] A meeting with a date and time in the past is refused with 400.
- [AC-18] A signed-in student explicitly starts Google account linking from Account settings, and the Google account is linked only to that same signed-in profile.
- [AC-19] A student can sign in with a previously linked Google account; an unlinked Google account is not matched or linked by e-mail.

## Traceability
<!-- Filled in from Exercise 3 onward: each AC id, and the test that names it. -->
| Criterion | Test |
| --- | --- |
| AC-1 | |
| AC-2 | |
| AC-3 | |
| AC-4 | |
| AC-5 | |
| AC-6 | |
| AC-7 | |
| AC-8 | |
| AC-9 | test/groupFeatures.test.js — [AC-9] A group owner creates a meeting from group details and sees it in the group's meeting list |
| AC-10 | test/groupFeatures.test.js — [AC-10] A group member sees upcoming meetings from all their groups and no others |
| AC-11 | test/slice1.test.js — [AC-11] A visitor who opens the upcoming meetings page without signing in is redirected to the login page |
| AC-12 | test/slice1.test.js — [AC-12] A student who signs in with a valid test account and opens the upcoming meetings page sees all upcoming meetings belonging to their groups, with each meeting's group name, date, time and physical location |
| AC-13 | test/slice1.test.js — [AC-13] When an upcoming meeting is deleted from the database and the student reloads the upcoming meetings page, that meeting no longer appears in the list |
| AC-14 | test/slice2.test.js — [AC-14] A group owner can create a meeting for a group they own by providing a future date and time and a physical location |
| AC-15 | test/slice2.test.js — [AC-15] A meeting cannot be created for a group that does not exist; the request is refused with 404 |
| AC-16 | test/slice2.test.js — [AC-16] A student who is not the group owner cannot create a meeting for that group; the request is refused with 403 |
| AC-17 | test/slice2.test.js — [AC-17] A meeting with a date and time in the past is refused with 400 |
| AC-18 | test/googleAuth.test.js — [AC-18] Google linking requires the signed-in user and an explicit link request |
| AC-19 | test/googleAuth.test.js — [AC-19] Google sign-in accepts linked identities but does not match accounts by email |
| Supporting Requirement (Owned Groups API) | test/ownedGroups.test.js — [AC-OwnedGroups-1] Unauthenticated request to GET /api/groups/owned returns 401<br>test/ownedGroups.test.js — [AC-OwnedGroups-2] Authenticated user with owned groups receives only their own groups<br>test/ownedGroups.test.js — [AC-OwnedGroups-3] Authenticated user with no owned groups receives an empty array |

## Spec vs result
<!-- After the agent builds the slice: which criteria passed, which it missed or reinterpreted, and what you changed in this spec because of it. -->

- Passed:
  - AC-11: Unauthenticated visitors are redirected to `/login.html` when opening the Upcoming Meetings page.
  - AC-12: The signed-in seeded student sees upcoming meetings belonging to their active groups, including group name, date and time, and physical location.
  - AC-13: A meeting deleted directly from PostgreSQL no longer appears after reloading the Upcoming Meetings page.
  - The unauthenticated API check returns `401 Unauthorized` for `GET /api/meetings/upcoming`.
  - Automated Slice 1 tests passed: 3/3 (AC-11, AC-12, AC-13).

- Missed:
  - The initial authentication middleware used `req.path` to identify API requests. Because the middleware runs inside a mounted Express router, the API request was incorrectly treated as a page request and returned `302 Found` instead of `401 Unauthorized`.
  - The automated tests did not catch this incorrect API response. It was discovered during manual verification.

- Changed:
  - Clarified the authentication requirement in the Slice 1 specification: unauthenticated access to the Upcoming Meetings page must redirect to `/login.html`, while an unauthenticated request to `GET /api/meetings/upcoming` must return HTTP `401 Unauthorized`.
  - Updated the first relevant Slice 1 criterion to explicitly distinguish page redirects from API authentication responses.
