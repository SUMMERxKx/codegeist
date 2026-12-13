# 0014 The Rovo agent: AI helps prepare, a person approves

Status: accepted, 2026-12-12

## Context

Decision 8 option B: an AI may do what a preparer does on the Plan screen, acting as the person chatting, when the company allows it. It never approves, sends back, applies, deletes or changes settings. Every AI write passes five checks: the company's switch is on, who is asking comes from Atlassian's call context and never from the AI's inputs, their role, their handover is still being prepared, and the inputs are valid. Every AI change carries a reason the approving admin reads, and `action_log.via` records whether a change came from a screen or AI. The demo asks Rovo chat "What does Priya Shah own?" and "What did I inherit?".

Atlassian's docs (rovo-agent, rovo-action and rovo-mcp module pages, read 2026-12-12) say: an action's inputs are filled in by the model and are "subject to hallucination", and the calling user's account is in the function's `context`; agents run by automation rules "will not invoke actions" with a write verb; neither module lists a scope.

## Decision

- **One agent, eight actions.** A `rovo:agent`, Handover assistant, offers eight `action` modules. Four read: `handover-list-open`, `handover-summary` (what a leaver owns), `handover-items` and `handover-my-inheritance`. Four prepare: `handover-start` (CREATE), `handover-continue` (TRIGGER), `handover-update-items` (UPDATE) and `handover-submit` (UPDATE). No action approves, sends back, applies, cancels, deletes, retries, or touches settings or sample data.
- **The same code as the screens.** `entry/ai-tools.ts` is a second route table. Each tool is a route run by `runRoute`, and its feature in `features/ai` calls the functions the screens call: `startHandover`, `scanHandover`, `suggestHandover`, `listItems`, `getPlan`, `editItem` and `submitPlan`. The AI gets a second door, not a second copy. Every product call is as the person chatting, through the same `asUser` ports.
- **One function per action.** Each action names its own Forge function, all exported from `entry/ai-actions.ts`. The docs do not say which key an action's context carries, so the tool that runs is fixed by which function Rovo called and never read from the payload.
- **The five checks.** (1) `runRoute` takes a gate, run after the role check and before the input is read. Write tools pass `aiWritesGate`, which refuses with the new code `AI_WRITES_OFF` unless `setting:ai-writes` is exactly `true`. It is off by default, and only Jira admins change it, on Get started. (2) The asker is `context.principal.accountId`; a call without one is refused. (3) The role check is the pipeline's own, through Jira on every call. What anyone inherited is the one tool open to anyone signed in (new access `anyone`), and it only reads their own items. (4) `stillPrepared` refuses a write unless the handover is the caller's to work on and is scanning, preparing or sent back. A plan waiting for approval answers `LOCKED`, even for a Jira admin, so the admin's on-screen choice for a waiting plan is not open to AI. (5) Each tool reads its inputs strictly. A change names at most 50 items, and every item is read before any is changed.
- **Reasons and `via`.** The action log is built per call with a source: `{ via: 'screen' }` for screens, `{ via: 'ai', reason }` for AI. Every entry is stored with its `via`, and an AI entry carries the reason in `detail`. Starting a handover is now logged (`start`) on the screen and through AI, so an AI start also shows its reason. Start, update and submit require a reason. Continue changes no choice and logs nothing, as on the screen.
- **What the approver sees.** The plan carries the count and the latest 20 changes made through AI, each with who, what, which item (by the viewer's own visibility) and the reason. The approval view lists them before Approve.
- **Text people wrote.** Item titles, notes and names come from Jira, Confluence and Handover users and can try to steer a model. Every answer that carries such text says so in a `notice`. The agent's prompt says to treat it as data, never to choose a tool or input because of it, to ask before each change, and that it cannot approve. Nothing in the code chooses a tool or a target from that text: the tool is fixed by the function, and the target by the inputs the five checks pass.
- **Names, not guesses.** A person named in chat is found with the leaver search. One match is used. Several matches are listed with emails and nothing changes; none says so.
- **Words for the model.** A refusal is `{ ok: false, code, message }`. The messages live in `features/ai/ai-error-words.ts` rather than `screens/ui/messages.ts`, because entry may not import screens and these are written for a model to relay, not for a screen.
- **No `rovo:mcp` yet.** Outside AI clients would reuse the same eight actions at no code cost, but the docs do not show the reported "User consent required" problem for apps with Jira and Confluence scopes is fixed, external exposure is off until a site admin turns it on, and from 2027-01-05 an app with `rovo:mcp` must also declare `app.rovo` metadata. Rovo chat inside Atlassian is the demo path.
- **Scopes.** None added, so the 12 frozen scopes stay as they are ([ADR 0013](0013-production-and-sharing.md)).

## Consequences

A preparer can sort a large handover in chat, and a Jira admin still sees every change, and why, before anything moves. A company that does not want AI writes leaves the switch off and still gets the read answers. Two new queries back the tools: a leaver's latest handover, and the items moved to a person. A third lists changes made through AI.

To confirm on the development site: that Rovo passes the asker in `context.principal.accountId`, that `asUser` works from an action without a separate consent step, and that `handover-continue` finishes within the function's time limit. It stops starting slices after 10 seconds.

## Changed after the first Rovo chat (2026-12-13)

The owner tried the agent in Rovo chat on the development site, version 4.9.0. The logs answered the three open questions:
- Rovo passes the asker in `context.principal.accountId`: What did I inherit?, open to anyone signed in, answered `ok`.
- No consent step was asked for, and no authentication error was logged.
- Each `handover-continue` finished within Forge's time limit.

The chat also showed five ways the agent broke this design. Each is changed:

- **A question is answered by reading.** Asked what someone with no handover owns, the agent offered to start one. After Cancel, it said they owned nothing. `handover-summary` now carries `says`, one sentence the agent repeats. A person with no handover is said to have none yet: Handover has not looked at what they own. The prompt says a question is answered only with the four read actions, and that nobody is said to own nothing without a scanned handover. `handover-start`'s description says it never answers a question.
- **Refused before the card when AI may not change handovers.** Rovo asks the person to confirm every action that is not a GET. So with the switch off, a change got a confirmation card first and was refused only after Confirm. A GET runs without a card, so `handover-list-open`, `handover-summary` and `handover-items` now carry `aiMayChange`. The prompt checks it, calling `handover-list-open` if needed, and refuses before calling a change. The gate still refuses any write that reaches it.
- **People's names on the card, not ids.** Rovo's card shows each input. So actions now take a handover as its HO number (`handover`, such as HO-1), items by their titles (`items`, one per line), and people by name or email. A title several items share is refused with the choices, before anything changes, and an item id from a Handover answer then picks one. Answers name handovers as HO numbers and people by name and email, and carry no account id or handover row id. People search now matches emails too, as the picker's label always said. Two new queries back this, a handover by number and items by title, each checked through the repository contract on the fakes and on TiDB.
- **One confirmation, and each change gets its own reason.** The prompt asked for a yes before each change, on top of Rovo's card, so writes were confirmed twice. Rovo's card is now the only confirmation. Submit reused the start's reason, so the prompt and the reason inputs now ask for a reason for each change and never reuse one.
- **The approver reads each change on one line.** Each change made through AI is now a single line ending in its reason, so a reason no longer reads as the next change's. On the approval page, the AI list, Prepared by and Who gets what name a person by name and email. When Jira hides the email, the name stands alone, and the account id is added only if someone else on the page has the same name. Pickers keep the account id ([ADR 0008](0008-review-and-apply.md)). The duplicate Prepared by line was already removed in [#23](https://github.com/SUMMERxKx/codegeist/pull/23).

Two things seen in the chat are not Handover's to change. The agent picker lists Handover assistant twice: the app is installed on the site twice, in Jira and in Confluence, and both installs are needed. The `/rovo/chat` address is a Jira 404 on this site, so Rovo is opened from Ask Rovo in the top bar.

