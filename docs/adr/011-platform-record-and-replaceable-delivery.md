# ADR-011: Platform Record with Replaceable Delivery

## Status

Accepted

---

## Context

Fosters and the people who support them already use email and messaging apps. Asking everyone to learn and sign in to a new system would discourage use. Conversations kept only in those apps, however, become separated from the animal and can be lost.

The platform needs to meet people where they are while keeping one lasting record.

---

## Decision

The platform holds the record. Email and messaging apps only deliver it and can be replaced.

### Email

- A Request can be emailed to a main recipient with others copied.
- Any external address is allowed, including an existing shared address. Recipients do not need an account.
- Each email shows the conversation so far.
- Replies are saved to the Request and shared with its participants.

### Messaging

A messaging bot lets the foster send updates and photos and receive reminders. Information sent through the bot is saved to the platform record.

### Boundaries

- Delivery is separate from the record. A failed email or message does not remove or reverse what was saved.
- A sent message does not show that anyone has read it or is acting on it.
- Provider-specific behavior stays behind Integration Services. No provider is selected.
- Messages from outside the platform must be checked before they are added to a record. How to confirm that a reply came from a known participant remains open for Solution Design.

---

## Consequences

### Benefits

- People can take part using tools they already have.
- The full conversation stays with the Request, and with the animal for a Health Request.
- An email or messaging provider can be replaced without losing history.

### Tradeoffs

- Once an email is sent, the platform cannot control how it is stored or forwarded. Because each email includes the conversation, a mistaken address exposes more than one message.
- With a shared address, the platform may not know which person replied.
- Incoming email and messages must be matched to the right record and protected against false senders.
- Delivery can fail without the sender noticing, so failures must be visible.

---

## Alternatives Considered

### Use a chat product as the record

Rejected. History would depend on another product's accounts, retention, and availability. Conversations would be separated from the animal's photos and health history, and replacing the product could mean losing them.

### Use an email inbox as the record

Rejected. Messages would be spread across mailboxes and could not be reliably connected to an animal.

### Require everyone to sign in

Rejected. It would exclude occasional recipients and slow the response to a concern.

---

## Relationship to Existing ADRs

- [ADR-001 — Platform-First Architecture](001-platform-first.md): email and messaging are replaceable ways to reach the platform, not the platform itself.
- [ADR-006 — Platform-Owned Business Information](006-platform-owned-business-information.md): delivery state remains separate from business state.
- [ADR-010 — Shared Channels and Requests](010-shared-channels-and-requests.md): defines the Request that is delivered.

The accepted communication rules for [Volunteer Task Coordination](../capabilities/volunteer-task-coordination.md) are unchanged.

## Related Documents

- [Foster Care](../capabilities/foster-care.md)
- [Architecture](../architecture.md)
