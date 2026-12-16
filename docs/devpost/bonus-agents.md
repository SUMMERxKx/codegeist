# Bonus write-up: Best Agents

Do not submit this write-up until production includes the Handover assistant and the latest chat retest passes.

## What the assistant does

I built the Handover assistant with Forge's `rovo:agent` module and `action` modules. It has 4 read tools and 4 preparation tools.

An admin or preparer can ask which handovers are open, what a leaver's latest handover found and which items are in a handover. A signed-in person can ask what they inherited. That tool reads only the items handovers have moved to them. Other reads require the relevant admin or preparer access. The answer about a leaver names up to 50 successors and counts the rest. A person without a handover has not been scanned. That is different from owning nothing.

When the company permits AI changes, an admin or preparer can ask the assistant to start a handover, continue its scan and suggestions, choose successors, include or exclude items, add notes and submit the plan for approval. It acts as the person chatting and reuses the screens' feature functions. It does not have tools to approve, apply, send back, cancel, delete or change settings.

I designed it so AI prepares and a person approves. A Jira admin reviews the plan on the Handover screen, runs the fresh check and approves the transfers. Rovo's confirmation card confirms a preparation action. It does not approve moving ownership in Jira or Confluence.

## The company switch

The “Let AI help prepare handovers” switch is off by default. Only a Jira admin can change it in Get started. With it off, the assistant can answer permitted read questions, but backend gates refuse preparation writes. The prompt also checks the read response's `aiMayChange` before offering a write.

## Checks on every AI change

Handover enforces these checks in the backend:

1. The company's AI preparation switch must be on.
2. The caller must come from Atlassian's action context. An AI input cannot name the caller.
3. Jira must confirm the caller's role on that call. Preparers can work only on their own permitted handovers and cannot prepare their own departure.
4. An existing plan must still be in a preparation stage the caller can work on. Waiting plans are locked to AI, including for admins. Starting a plan uses the same leaver and access checks as the screen.
5. Inputs must pass strict validation. People and items must resolve to allowed targets. Ambiguous names or titles return choices instead of guessing. Successors pass the normal eligibility checks.

A start, item change or submission requires a reason. Those changes are logged as coming through AI, with the caller and reason. The approver sees the AI change count and the latest 20 logged changes with their reasons. Continue advances scan and suggestion progress, which can fill in or refresh suggested successors. It does not replace a choice a person made or add a choice-change log entry.

The assistant treats item titles, names and notes as data, because people wrote them. Tool answers carry that notice and the prompt says not to follow instructions found in that text. The tool function fixes which operation runs, and the backend checks the requested targets and permissions. Prompt instructions guide the conversation. They do not replace those checks.

Cards take HO numbers, item titles and people by name or email. Rovo's card is the confirmation for a preparation change, with a fresh reason for each change. These tools are not exposed through `rovo:mcp`.
