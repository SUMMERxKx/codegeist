# Bonus write-up: Best Agents

**Before submitting: I must confirm that the shared production install includes the Handover assistant and that its latest fixes pass a fresh Rovo chat retest. Production does not have the agent in the recorded release. The latest fixes are on main and are waiting for that chat retest.**

Review draft. I will update this note from release and test evidence before claiming the assistant is ready for judges.

## What the assistant does

I built the Handover assistant with Forge's `rovo:agent` module and `action` modules. It has 4 read tools and 4 preparation tools.

I can ask which handovers are open, what a leaver's latest handover found, which items are in a handover and what I inherited through finished handovers. The inheritance tool is available to a signed-in person and reads only their own transferred items. Other reads require the relevant admin or preparer access. A person without a handover has not been scanned. That is different from owning nothing.

When the company permits AI changes, I can ask the assistant to start a handover, continue its scan and suggestions, choose successors, include or exclude items, add notes and submit the plan for approval. It acts as the person chatting and reuses the screens' feature functions. It does not have tools to approve, apply, send back, cancel, delete or change settings.

I keep the rule simple: AI prepares and a person approves. A Jira admin reviews the plan on the Handover screen, runs the fresh check and approves the transfers. Rovo's confirmation card confirms a preparation action. It is not approval to move ownership in Jira or Confluence.

## The company switch

I leave “Let AI help prepare handovers” off by default. Only a Jira admin can change it in Get started. With it off, the assistant can answer permitted read questions, but backend gates refuse preparation writes. The updated prompt also checks the read response's `aiMayChange` before offering a write. That prompt change still needs its chat retest.

## Checks on every AI change

I enforce these checks in the backend:

1. The company's AI preparation switch must be on.
2. The caller must come from Atlassian's action context. An AI input cannot name the caller.
3. Jira must confirm the caller's role on that call. Preparers can work only on their own permitted handovers and cannot prepare their own departure.
4. An existing plan must still be in a preparation stage the caller can work on. Waiting plans are locked to AI, including for admins. Starting a plan uses the same leaver and access checks as the screen.
5. Inputs must pass strict validation. People and items must resolve to allowed targets. Ambiguous names or titles return choices instead of guessing. Successors pass the normal eligibility checks.

I require a reason for a start, item change or submission. Those changes are logged as coming through AI, with the caller and reason. The approver sees the AI change count and the latest 20 logged changes with their reasons. Continue advances scan and suggestion progress. It does not change a review choice or add a choice-change log entry.

I tell the assistant to treat item titles, names and notes as data, because people wrote them. Tool answers carry that notice. The tool function fixes which operation runs, and the backend checks the requested targets and permissions. Prompt instructions help guide the conversation. They do not replace those checks.

## What I have verified and what remains

The first development chat exercised reads, starting and continuing a handover, a successor change and submission. It verified that writes were refused with the company switch off and that the assistant refused approval and apply. The approving screen showed AI changes and reasons.

That chat also found failures. A read question offered to start a handover and then wrongly said the person owned nothing. Cards exposed raw IDs, some changes asked for confirmation twice and submission reused an earlier reason. I changed the prompt and tool inputs on main to address those findings. Cards now take HO numbers, item titles and people by name or email. Rovo's card is intended to be the only confirmation, with a fresh reason for each change. I still need to confirm those behaviors in chat. I also need to exercise a Jira item change, because that test leaver had no Jira items in the first run.

I have not exposed these tools through `rovo:mcp`. This write-up is for the Rovo agent bonus.

## Review evidence, not submission text

I checked this draft against [the manifest](../../app/manifest.yml), [AI routes](../../app/src/entry/ai-tools.ts), [the shared permission pipeline](../../app/src/shared/pipeline.ts) and [the agent decision and first-chat fixes](../adr/0014-rovo-agent.md). [Development notes](../demo/dev-site.md) record the chat run. [Release notes](../release-notes.md) identify what the production installation currently contains. I must check both records again before removing the opening note.
