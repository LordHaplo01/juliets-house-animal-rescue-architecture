# ADR-010: Shared Channels and Requests

## Status

Accepted

---

## Context

A foster needs to raise a health concern with the right people and keep the conversation with the animal's history. Other areas of the organization have a similar need to ask for something, involve people, and see whether it was resolved.

Task Coordination defines Task Discussion, but only for conversation about a Task. It does not provide a way to raise a concern. Building a separate conversation feature for each capability would repeat the same work and give people several ways to do the same thing.

---

## Decision

Channels and Requests are shared across the platform.

### Channel

A Channel covers one area, such as Health, Adoption, or Laundry. Channels work the same way, with different messages and recipients. Each has:

- An owner
- A configured message
- Default recipients
- Its own tracking rules

### Request

A Request is raised in a Channel. It has a subject, status, participants, conversation, photos, and history.

A Health Request or Adoption Request belongs to an animal and stays in that animal's history.

### Participants

Participants can add others to a Request, either a person or a role. Adding a role reaches everyone who holds it.

A person who is not yet on the people list can be added with a name and email address. They join the platform-wide people list with no role and no sign-in.

Anyone added receives the conversation so far and is included in later messages. Adding someone does not assign responsibility to them.

In the first version, adding others requires signing in. How someone taking part only by email can add another person remains open for Solution Design.

### Boundaries

- A Request is not a Task. Coverage and commitment rules stay with Task Coordination.
- Laundry can become a Channel later. That would not change its Task rules.
- A Request never replaces a phone call for urgent concerns.
- Channels and Requests do not establish general-purpose chat.

---

## Consequences

### Benefits

- People learn one way to ask for help, whatever the area.
- Conversations, photos, and outcomes stay together and can be found later.
- A new area can be supported by adding a Channel instead of a new system.
- Each Channel can track its Requests in a way that suits its work.

### Tradeoffs

- Anyone added sees the earlier conversation, so participants must consider who should receive it.
- A shared design must avoid rules that suit only one area.
- The difference between a Request and a Task must be clear to the people using them.
- Because adding someone does not assign responsibility, a Request can have participants and still have nobody acting on it. Ownership and hand-off are planned for later.
- The word "channel" is also used for communication methods such as SMS and email. The [Glossary](../glossary.md) defines the difference.

---

## Alternatives Considered

### Separate incident and task systems

Rejected. A health incident system beside a task system would duplicate participants, conversation, photos, and history. Each new area could then require another system.

### Treat everything as a Task

Rejected. A Task coordinates coverage through volunteer commitments. A health concern needs a conversation and an outcome, not coverage. Combining them would weaken accepted Task rules and make concerns harder to raise.

### Extend Task Discussion

Rejected. Task Discussion belongs to a Task, and most Requests do not have one.

---

## Relationship to Existing ADRs

- [ADR-002 — Reusable Business Services](002-reusable-business-services.md): Channel and Request rules belong in Business Services and are reused by other capabilities.
- [ADR-005 — Reusable Document Service](005-reusable-document-service.md): Request photos are managed through the Document Service.
- [ADR-006 — Platform-Owned Business Information](006-platform-owned-business-information.md): Requests are platform-owned business information. Task Discussion remains associated with Task Coordination.
- [ADR-007 — Platform Animal Identity](007-platform-animal-identity.md): a Health or Adoption Request refers to an animal by its platform identifier.
- [ADR-008 — Platform-Wide People and Roles](008-platform-people-and-roles.md): supplies the people and roles that can be added.

## Related Documents

- [Foster Care](../capabilities/foster-care.md)
- [Volunteer Task Coordination](../capabilities/volunteer-task-coordination.md)
- [Architecture](../architecture.md)
