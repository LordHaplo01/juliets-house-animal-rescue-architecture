# ADR-009: Separate Deployment for Each Organization

## Status

Accepted

---

## Context

The platform is being built for Juliet's House Animal Rescue. A sister organization may use it later. Organizations can differ in their rules, contacts, checklists, and terminology, and each is responsible for its own information about people and animals.

Existing documentation assumes one organization and does not say how another would be supported.

---

## Decision

Each organization has its own deployment and its own data. Deployments do not share records, people, or settings.

The following are organization settings rather than fixed platform behavior:

- Rules and choices
- Contacts
- Checklists
- Messages
- Units
- Branding

Settings are held in configuration. A settings screen is not required by this decision. Contact details and other private values must not be stored in the publicly mirrored repository.

---

## Consequences

### Benefits

- One organization's information is kept apart from another's by design.
- An organization can take over, move, or retire its deployment independently.
- Capabilities do not need rules for separating organizations within shared data.

### Tradeoffs

- Each deployment must be updated, monitored, and backed up separately.
- A person who helps two organizations is listed in each.
- Sharing information between organizations would need a separate decision.
- Organization-specific behavior must be identified and made configurable instead of being written into the platform.

---

## Alternatives Considered

### One shared deployment for all organizations

Rejected. It would require every capability to separate organizations correctly, and a mistake could expose one organization's information to another.

### A separate copy of the platform source for each organization

Rejected. Copies would drift apart and repeat maintenance. Differences belong in settings.

### Support Juliet's House only

Rejected. Fixing organization-specific values in the platform would make later reuse and handoff harder.

---

## Relationship to Existing ADRs

- [ADR-001 — Platform-First Architecture](001-platform-first.md): each deployment is a complete Volunteer Platform.
- [ADR-008 — Platform-Wide People and Roles](008-platform-people-and-roles.md): "platform-wide" means within one organization's deployment.

This decision does not select a hosting model or change the authorized deployment mechanism.

## Related Documents

- [Vision](../vision.md)
- [Architecture](../architecture.md)
- [Foster Care](../capabilities/foster-care.md)
