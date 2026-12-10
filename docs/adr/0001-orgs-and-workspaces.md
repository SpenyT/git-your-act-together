# 1. Orgs own workspaces; everyone has a personal org

Date: 2026-12-09. Status: accepted. Built so far: workspaces (one personal workspace per account), archiving.

## Context
Today every account gets one personal workspace (`20261216000000_workspaces.sql`). Projects, items, labels,
waits, logs and the change log belong to it, and people reach it through `workspace_members`. Sharing, orgs and
several workspaces per person are coming, and some choices made now (labels, project addresses, archiving) have
to fit them.

## Decision
- **Org → workspaces → work.** An org owns workspaces; a workspace owns projects, items, labels and the rest.
- **Everyone has a personal org.** Sign-up makes a personal org holding the personal workspace (what exists today,
  one level up). A company is an org with more members. Sharing means inviting someone to an org or a workspace;
  billing and sign-in rules attach to orgs. One code path: no "owned by a user or by an org" split.
- **Labels belong to a workspace.** **Label sets** (saved groups of labels to apply) belong to the person who saved
  them, so they work in every workspace that person can reach.
- **Archiving at every level.** An item or a project archived is out of the plan and every view, with everything
  inside it (worked out by the engine, never written down the tree). A workspace can be archived by its owner
  (`set_workspace_archived`), never the personal one. An archived workspace is hidden from switching, from
  planning and from the assistant, and is read-only; that enforcement comes with switching between workspaces.
  Archiving an org is left to the orgs work.
- **Addresses carry no workspace yet.** A project's page is its code path (`/organize/projects/math-221/labs`),
  read against the current workspace. With several workspaces, a path found in more than one asks which, or
  gains a workspace prefix. With encryption on, the address uses the project's id so no name reaches a server log.

## Consequences
- Orgs, invites and switching are their own project; nothing in this round builds them.
- New tables stay keyed by `workspace_id` (work) or `user_id` (personal settings, label sets), never by org, so
  adding orgs is a table above workspaces, not a re-key.
- Per-workspace encryption keys come with sharing (today the vault key is per person).
