# Session transition ownership (#73)

Join-request state is owned by `services/join-transitions.js`. App owns a single
session command, `updateSession(patch)`, for screen, mode, room ID, role,
spectator state and rematch decisions. Navigation, the online session hook and
the remote event router share this command.

The command applies the patch to the live callback ref before scheduling the
React update. Local actions and consecutive transport callbacks can therefore
read a complete room transition before React commits.

Board state has the same single owner in `hooks/useBoardState.js`. The setters
for the puzzle, artwork, room members, selection, digit lock and spectator
hints publish to the live ref themselves (`useLiveState`), and the pending hint
does the same in `useFeedbackTimers`. Hooks and the remote router only call the
setter; no module writes these fields to the ref directly, and no ref is written
while rendering. `clearBoardInteraction` and `clearRemoteCursors` define once
what a replaced puzzle or a left room must not carry over. Remaining callback
data (preferences, dialogs, lobby list, messages) is published from a layout
effect after commit. The board domain and the transport's convergence cache keep
their existing responsibilities.

## Existing behavior and responsibilities

| Transition | Orchestrator | State and effects |
| --- | --- | --- |
| Solo start / saved Solo restore | `useOnlineSession.startNewSoloGame` | Engine generation or stored hydration, preferences, background, host identity; retain an occupied room on replacement; persist and optionally publish |
| Setup play / resume / back | `useNavigationAndSetup` | Confirmation, selection and focus; host room publication; detach a guest when leaving |
| Watch entry / exit | Session and navigation hooks via `updateSession` | Cancel pending admission, clear visual state, load cached snapshot, join spectator channel or lobby, update URL |
| Request / approval / rejection / cancellation | `join-transitions` for request state; hook and router for effects | One pending request and timeout, queued host requests, consume before callbacks/publication; hook retains room, routing and feedback effects |
| Host departure / continue Solo | Presence callbacks and `useNavigationAndSetup.detachCoopToSolo` | Accepted membership, mini-game departure, retain board, explicit host continuation and persistence |
| Rematch request / acceptance / cancellation | Navigation hook and remote router via `updateSession` | Existing protocol and engine replacement, background, hints and selection resets, persistence and publication |
| Reconnect / cached-page restore | Online client and session lifecycle effect | Reuse transport/subscriptions and policy; history/recovery and presence refresh; no new puzzle or application timer |

The map describes current ownership, including remaining duplication. The board
engine stays independent of React, storage, DOM, audio and broker transport. Room
authority, peer compatibility and causal snapshot acceptance stay in their
existing services and run before remote transition callbacks.

## Join command boundary

`createJoinTransitions` takes live state/client/timer refs and only the two request
setters. Its commands are `begin`, `finish`, `cancel`, `enqueue`, `remove`,
`clearQueue` and `respondNext`. The remote router receives this command object;
it no longer receives request setters or the timeout ref. Navigation imports
shared cancellation/policy-drain operations from the service instead of importing
the online hook.

State is consumed in the live ref before notifying React or publishing a response.
Two callbacks in the same turn therefore see the consumed request even before a
React render. A repeated cancel sends no second cancellation. A completion with a
request ID cannot clear a replacement request or its timer. Queue deduplication
preserves the existing request-ID/requester-ID rule. Membership changes remove
only that requester's queued requests. Draining a queue clears it before any
response is sent. These are local ordering guarantees, not distributed admission
or delivery guarantees.

The hook retains the 30-second timeout, its existing timeout feedback and Watch
routing. A response or cancellation clears that timer; the timeout checks its
captured request ID before acting. Unmount retains its existing timer cleanup.
No persistence key, saved representation, URL, room admission policy, protocol
field, focus rule or transport lifecycle is changed.

## Why a command module first

A React reducer can represent the next render but its dispatch alone cannot
make a transition visible to a subsequent synchronous broker callback. The
current command keeps that synchronous ordering in one place. Seven navigation
and rematch setters are now one hook input. Board setters stay individual hook
inputs so each hook's dependencies remain visible; their ownership moved, not
their number. A live selection also fixed one ordering defect: the sync sent
after a shift now carries the moved host cursor instead of the previous cell.

Deliberately not done: a reducer or state framework, grouping setters into an
opaque object, and unifying the solver's two backtracking loops (hot path).

## Verification boundary

Request tests cover stale completions, replacement timers, repeated cancellation,
queue deduplication across callers and reentrant policy changes. Existing router,
hook and navigation tests characterize approval, rejection, timeout and Watch
behavior. Headless application/broker checks cover live admission and lifecycle.
The rematch regression asserts that the router updates the live decision before
persisting it. Native-device lifecycle verification remains tracked in #72.
