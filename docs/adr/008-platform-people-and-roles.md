# ADR-008: Platform-Wide People and Roles

## Status

Accepted

---

## Context

The Laundry proof of concept keeps its own list of people and permissions. Foster Care also needs to know who people are and what they may do. A second separate list would require the same person to be maintained twice and could allow the two to disagree.

[ADR-006](006-platform-owned-business-information.md) permits platform-owned business information but does not establish a platform-wide volunteer directory. That decision is made here.

---

## Decision

There is one platform-wide list of people. Each person can hold one or more roles, such as Foster, Health Director, or Task Coordinator. A person may also be listed with no role, such as someone added to a Request by name and email.

Each capability defines what those roles may do within it. Holding a role in the shared list does not by itself grant permission in every capability.

Laundry's separate list moves to the platform-wide list at a later date. Until then, the proof of concept continues to use its own list.

Authentication remains separate and replaceable. An authentication integration establishes who is signing in; the platform matches that identity to a person. Being listed as a person does not require having a sign-in account.

---

## Consequences

### Benefits

- A person is maintained once and recognized by every capability.
- A responsibility can be directed to a role instead of a named person.
- Permissions remain with the capability that understands them.
- The authentication provider can change without rebuilding the list.

### Tradeoffs

- The list holds personal information for the whole platform and needs careful access control.
- An incorrect role affects every capability that uses it.
- Laundry requires a later migration, and two lists exist until it is complete.

---

## Alternatives Considered

### Keep a separate list in each capability

Rejected. It repeats maintenance and allows records to disagree.

### Use the authentication provider as the list of people and roles

Rejected. It would tie business roles to a replaceable product and exclude people who do not sign in.

### Define all permissions centrally

Rejected. A central definition would need to know the rules of every capability, which belong in Business Services.

---

## Relationship to Existing ADRs

- [ADR-002 — Reusable Business Services](002-reusable-business-services.md): permission rules remain in Business Services.
- [ADR-006 — Platform-Owned Business Information](006-platform-owned-business-information.md): this decision adds the platform-wide list that ADR-006 did not establish. It does not otherwise change ADR-006.

## Related Documents

- [Foster Care](../capabilities/foster-care.md)
- [Volunteer Task Coordination](../capabilities/volunteer-task-coordination.md)
- [Architecture](../architecture.md)
