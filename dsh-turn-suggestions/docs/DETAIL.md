# Implementation notes

- Host: `index.js` binds auxiliary model slot `turn-suggestions` (bundle page), registers projection `turnSuggestionsV2`, listens to `session/event` for `user/message` / `turn/start` / `turn/end`, and appends `plugin:turn-suggestions/ready` records.
- Helpers: `lib/helpers.js` builds a bounded transcript from session events and parses model output into one single-line suggestion via `parseSuggestion(raw)`.
- Projection: `lib/projection.js` (stateVersion 2) stores the latest active suggestion `{id, turn, text}`; legacy `{id, turn, prompts}` records are normalized to the first prompt. A new user message or turn start clears it.
- Client: `client.js` registers `conversation.input.overlay`; it reads `useProjection('turnSuggestionsV2')` with fallback to legacy `turnSuggestions`, `useInput` and renders gray italic ghost text aligned over the empty composer. Tab / ArrowRight call `inputActions.setDraft(text)` to accept into an editable draft; the component never calls `prompt` or `submit` itself. Enter before acceptance does nothing because the draft stays empty. Any draft/attachment input dismisses the current suggestion.
