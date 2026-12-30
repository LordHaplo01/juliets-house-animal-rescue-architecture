# Foster Care

## Purpose

Define the Business Capability for keeping a lasting record of each animal in foster care and asking for help when something needs attention.

This specification is limited to Version 1. Later ideas are kept in the [Foster Care backlog item](../../backlog/002-foster-care.md). It does not define technical Solution Design.

## Status

Architecturally accepted. Not implemented. Solution Design has not started.

Foster Care is the first slice of Foster Management. The rest of Foster Management is not defined here.

---

## Audience

- Fosters
- Organizational stakeholders and business analysts
- Architects and developers
- Future maintainers

---

# Business Goal

Give one foster an attractive, modern web page that puts the animals first, with each animal's photos, updates, and health information kept together.

Version 1 is built for one foster's own use and designed to extend to others. The web experience is its main product. Requests, email, and messaging support it.

---

# Actors

| Role | Responsibility |
| --- | --- |
| Foster | Maintains the records of assigned animals and raises Health Requests. The only signed-in user at first. |
| Health Director | Reviews and responds to Health Requests and may update any animal's record. Invited after email replies work. |
| Administrator | Manages people, access, and settings. |
| Email recipient | Receives a Request by email and may reply. May be a default recipient or someone added to the Request. Does not need an account. |

People and roles come from the platform-wide list described in [ADR-008](../adr/008-platform-people-and-roles.md).

---

# Preconditions

- The foster is signed in, or is using a messaging bot connected to that foster.
- The animal has a platform record, or the foster is creating one. A Pawlytics identifier is not required.
- Default recipients and messages are configured before a Request is emailed.

---

# Trigger

This capability begins when a foster:

- Starts caring for an animal
- Records an update or photo
- Has a health question or concern
- Changes an animal's care status

---

# Business Flow

Version 1 is delivered in four steps. Each step is useful by itself.

## Step 1: Web Experience and Animal Record

1. The foster opens a home page of current animals with prominent photos.
2. The foster selects an animal and sees a large photo, a short status, and a timeline of photos and updates.
3. The foster records an update, such as a photo, note, weight, or health observation.
4. Health information is available on the page but is secondary to the animal and its photos.
5. When an animal's situation changes, the foster records a new care status.

## Step 2: Health Requests by Email

1. The foster raises a Health Request from an animal's page.
2. The platform saves the Request in the animal's history.
3. The platform emails the Request to the configured default recipients, one main recipient with others copied, using the configured message.
4. A signed-in participant adds another person or a role to the Request when more help is needed.
5. The platform emails the Request, with the conversation so far, to anyone added and includes them in later messages.
6. The foster marks the Request resolved when the concern has been addressed.

## Step 3: Email Replies

1. A recipient replies by email.
2. The platform saves the reply to the Request and shares it with the participants.
3. After this step works, the Health Director is invited to sign in.

## Step 4: Messaging Bot

1. The foster sends an update or photo through a messaging app.
2. The platform saves it to the correct animal's record.
3. The foster receives reminders through the same app.

---

# Business Rules

## Recording

- Everything is optional. No health field prevents an update from being saved.
- Blank means "not recorded," never "normal."
- The platform does not diagnose or replace veterinary advice.

## Photos

- The newest photo is shown by default unless one is pinned.

## Care Status

Each animal has one current care status:

| Care status | Meaning |
| --- | --- |
| In care | The animal is currently with the foster. |
| Adopted | The animal has been adopted. |
| Transferred to another foster | Another foster now cares for the animal. |
| Returned to the rescue | The animal has gone back to the rescue. |
| Died | The animal has died. |

- Each change records a date and an optional note.
- Earlier statuses are kept, because an animal can come back.
- Leaving care never deletes the record.
- Past animals have their own area of the web experience, and reminders for them stop.
- An animal that comes back returns to the current animals with its earlier history.
- An animal that died is shown respectfully and is left out of reminders, highlights, and celebratory wording.

## Adoption Details

- Adoption adds optional fields: the date, the adopter's first name, and a note about the new home.
- Adopter addresses, phone numbers, and email addresses are not recorded, including in notes.
- The official adoption record stays in Pawlytics.

## Access

- Every signed-in user can view every animal's record, except as stated below.
- **Exception:** adoption details about people are visible only to the animal's foster and Administrators. They are not included in Requests, emails, or bot messages.
- Only the animal's assigned foster, the Health Director, and Administrators can edit its record. The Health Director's access does not include adoption details about people.
- There is no public or guest access to the web experience. An email recipient sees only what is emailed.

## Health Requests

- A Health Request is raised in the Health Channel, belongs to one animal, and stays in that animal's history.
- It has a subject, an open or resolved status, participants, a conversation, photos, and history.
- Default recipients come from configuration.
- A signed-in participant can add a person or a role from the Request. Adding a role reaches everyone who holds it.
- A person who is not yet on the people list can be added with a name and email address. This does not give them an account or sign-in access.
- Anyone added receives the Request by email with the conversation so far and is included in later messages.
- Adding a participant does not assign responsibility.
- A Request may be emailed to any external address, including a shared address.
- Each email shows the conversation so far.
- **A Request never replaces a phone call for urgent concerns.** It must never be presented as contacting someone in an emergency.

---

# Business Artifacts

| Artifact | Meaning |
| --- | --- |
| Animal record | The platform's working record of one animal, identified by a platform identifier. |
| Update | Anything a foster chooses to record about an animal at a point in time. |
| Care status history | Each care status, with its date and optional note. |
| Adoption details | Optional information recorded when an animal is adopted. |
| Health Request | A concern or question about one animal, with its conversation and outcome. |

These are platform-owned working information under [ADR-006](../adr/006-platform-owned-business-information.md). They are not official animal records.

---

# Business Services

Foster Care is realized through Business Services that govern animal records, updates, care status, and access.

Channels and Requests are shared across the platform under [ADR-010](../adr/010-shared-channels-and-requests.md). Foster Care uses them; it does not own a separate version.

This document does not prescribe service decomposition, contracts, or APIs.

---

# Platform Services

- Document Service: manages photos. Its initial implementation supports Observation documents. Use by Foster Care is not yet implemented.
- Configuration Service: holds organization settings, including recipients and messages. Version 1 has no settings screen.
- ID Generation Service: may supply platform animal identifiers.
- Notification Service: planned. Supports email and reminders with visible delivery outcomes.
- Audit Service: planned. Supports attribution of changes to records.

---

# Integration Services

Email and messaging providers are reached through Integration Services and can be replaced under [ADR-011](../adr/011-platform-record-and-replaceable-delivery.md). No provider is selected.

Version 1 has no Pawlytics integration.

---

# User Experiences

- **Web:** the main experience. It is attractive, modern, mobile-friendly, and centered on the animals.
- **Email:** a way to receive and reply to Requests without an account.
- **Messaging bot:** a quick way for the foster to send updates and photos and receive reminders.

All experiences use the same record. AI is not required.

---

# Validation

Before saving, the platform confirms that:

- The person is known and allowed to make the change.
- The update, photo, or reply is matched to the correct animal or Request. An unclear match is not guessed.
- A care status change includes a date.
- A Request has a subject and at least one recipient before it is emailed.
- A person who is not yet on the people list has a name and email address before being added to a Request.

Missing health information is not an error.

---

# Error Conditions

- A photo cannot be saved.
- A message or reply cannot be matched to an animal or Request.
- A reply cannot be confirmed as coming from a known participant.
- An email or reminder cannot be delivered.

A delivery failure does not remove the saved Request. The foster must be able to see that delivery failed. The handling of failures and unconfirmed replies is an open Solution Design question.

---

# Human Review Requirements

- People decide what to record, what a health concern means, and when a Request is resolved.
- Foster Care does not create or modify official records. Any future change to Pawlytics requires the applicable human review and authorization.

---

# Security Considerations

- Require sign-in for the web experience.
- Limit editing and adoption details to the roles listed under Access.
- Treat incoming email and bot messages as untrusted until the sender is confirmed.
- Remember that emailed information leaves the platform's control, and that anyone added to a Request receives the conversation so far.
- Keep contact details in private configuration or protected platform data, never in this repository.
- Back up records and photos, and test recovery before others rely on them.

---

# Observability

The foster should be able to determine:

- Who recorded or changed information, and when
- Who was added to a Request, by whom, and when
- Whether a Request was sent or its delivery failed
- Whether a Request is open or resolved
- An animal's current and earlier care statuses

The platform must not present a sent email as having been read.

---

# Open Questions

For the organization:

- What adopter information may fosters keep?
- Which weigh-in frequency and other care rules should reminders follow?

For Solution Design:

- How is an email reply confirmed as coming from a known participant?
- How can someone taking part only by email add another person?
- How are delivery failures handled?
- Who can see adoption details if an animal changes foster?

---

# Future Enhancements

See Later Versions in the [Foster Care backlog item](../../backlog/002-foster-care.md). Those ideas are not implementation commitments.

---

# Related ADRs

- [ADR-005 — Reusable Document Service](../adr/005-reusable-document-service.md)
- [ADR-006 — Platform-Owned Business Information](../adr/006-platform-owned-business-information.md)
- [ADR-007 — Platform Animal Identity](../adr/007-platform-animal-identity.md)
- [ADR-008 — Platform-Wide People and Roles](../adr/008-platform-people-and-roles.md)
- [ADR-009 — Separate Deployment for Each Organization](../adr/009-separate-deployment-per-organization.md)
- [ADR-010 — Shared Channels and Requests](../adr/010-shared-channels-and-requests.md)
- [ADR-011 — Platform Record with Replaceable Delivery](../adr/011-platform-record-and-replaceable-delivery.md)

---

# Related Diagrams

No diagrams exist yet. Workflow and sequence diagrams should follow the experience design and [Diagram Standards](../diagram-standards.md).
