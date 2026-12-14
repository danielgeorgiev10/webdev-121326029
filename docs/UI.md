# UI checklist

<!-- Exercise 4 hands this in. Tick an item only when you have checked it, and replace
     the "how I checked" line with what you actually did. An unticked box is not a
     failure: it is a gap you then write into READINESS.md. A ticked box you cannot
     demonstrate at the defence is worse than an unticked one. -->

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [x] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked: inspected `public/css/style.css` and searched its declarations; non-zero margin, padding, and gap values use `--space-*` tokens, font sizes use `--font-size-*`, and body line-height uses `--line-height-body`.
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: measured all seven existing live pages at 380, 768, and 1280 CSS pixels; `scrollWidth` matched the available viewport width on each. Registration and edit screens are not implemented.
- [x] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked: Playwright `PerformanceObserver` recorded zero layout shift on one live load of each of the seven existing screens. After the CSS changes, it also recorded zero on all seven static page shells at 380, 768, and 1280 pixels; those local shells do not include successful API data loading.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [x] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: delayed the read-only Groups request in the browser and captured “Loading open groups...” in [groups-loading](ui/groups-loading.png).
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: searched for a deliberately nonexistent course and group; the live API returned no matches and the page suggested changing the search or creating a group. See [groups-empty](ui/groups-empty.png).
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: intercepted only the Groups API response in the browser and supplied a 503 JSON error; the page rendered a readable sentence. No database write was made. See [groups-error](ui/groups-error.png).
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: submitted a real course filter; the matching group card appeared without a page navigation. See [groups-success](ui/groups-success.png).

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: in the live Render browser, entered the disposable test account credentials with the keyboard (not shared in chat), tabbed to Sign In, and pressed Enter. After login, tabbed to Groups, entered “Web Development” in Course, submitted Search with Enter, and saw one matching group. Tabbed to Sign Out and pressed Enter; the protected Groups URL then redirected to Login. The core action was read-only; no group or meeting was changed.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: in the local preview, pressed Tab to focus Email address; Playwright reported a visible 2.4px solid blue outline. The stylesheet now defines a shared `:focus-visible` rule and no longer removes the input outline.
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: used Playwright to calculate WCAG contrast ratios from computed foreground and effective solid background colors on the seven existing live screens; no visible text measured below 4.5:1. Rechecked the seven local page shells after the CSS change; API-loaded content variants are not exhaustive in this check.
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: the live browser accessibility snapshot exposed “Email address” and “Password”; a DOM check found an associated label or accessible name for every input, textarea, and select on the seven existing pages. Registration and edit pages do not exist.
- [x] **The page has a correct `<title>` and `lang`.**
  - how I checked: the browser reported “Login - StudyGroups”; `rg` found a non-empty title and `lang="en"` in all seven existing `public/*.html` files.
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: Playwright measured every visible link, button, input, select, and textarea on the seven local page shells at 380, 768, and 1280 pixels; none was below 44 pixels. Navigation, form controls, and action buttons now have a 44px minimum height.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: used a browser-local `fetch` stub with a 1.8-second delay; the button showed “Thinking...” and the status was announced. No Gemini request was made for this capture. See [assistant-thinking](ui/assistant-thinking.png).
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: the same browser-local stub returned 503; the page showed a readable error and restored the Ask button. No Gemini request was made for this capture. See [assistant-failure](ui/assistant-failure.png).
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: the live Assistant page says records shown come directly from authorized application data, and `public/js/assistant.js` labels the completed answer as confirmed application data. A real model answer was not requested.

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - what I decided and why: keep the current light theme; this project has no theme preference or dark-mode requirement, and I will not add an untested theme for this exercise.

## Evidence

<!-- Screenshots of at least the four states of one screen, and of the model feature
     thinking and failing. A link to them is enough; they do not have to be in the repo. -->

![Live Login page](ui/login.jpg)
![Groups loading state](ui/groups-loading.png)
![Groups empty state](ui/groups-empty.png)
![Groups error state — browser-simulated 503](ui/groups-error.png)
![Groups success state](ui/groups-success.png)
![Assistant thinking state — browser-local stub](ui/assistant-thinking.png)
![Assistant failure state — browser-local 503 stub](ui/assistant-failure.png)

The Groups loading, empty, and success captures use the live page; the error capture uses a browser-intercepted 503. Assistant captures use a browser-local `fetch` stub and do not establish that the Gemini provider is reachable.
