# Foster Care

## Purpose

Define the Business Capability for recording animals when they are found, keeping a lasting record of each animal in foster care, and asking for help when something needs attention.

This specification is limited to Version 1. Later ideas are kept in the [Foster Care backlog item](../../backlog/002-foster-care.md). It does not define technical Solution Design.

## Status

Architecturally accepted. The [Solution Design](../solution-design/foster-care.md) is approved for step 1. Pieces 1a, 2, 1b, 3, and 4a are released and running on the server as of 2027-01-01 for one foster: sign-in, animals, photos, updates, health issues, the desktop layout, and the weight chart. A redesign and intake are accepted but not built. Care status and care schedules are not built yet.

Foster Care is the first slice of Foster Management. The rest of Foster Management is not defined here.

---

## Audience

- Fosters
- Organizational stakeholders and business analysts
- Architects and developers
- Future maintainers

---

# Business Goal

Give one foster an attractive, modern web page for tracking each animal's care, with its photos, updates, and health information kept together.

The Animal Page is a tracker first, with a large photo at the top. It is not a social feed.

Intake comes first for many animals. It records where they were found and creates their records, so nobody enters them twice.

Version 1 is built for one foster's own use and designed to extend to others. The web experience is its main product. Requests, email, and messaging support it.

---

# Actors

| Role | Responsibility |
| --- | --- |
| Foster | Adds intakes, maintains the records of assigned animals, and raises Health and Adoption Requests. The only signed-in user at first. |
| Health Director | Reviews and responds to Health Requests and may update any animal's record. May adjust a rescue rule for one animal. Invited after email replies work. |
| Administrator | Adds intakes, assigns animals to fosters, and manages people, access, and settings, including rescue rules. May adjust a rescue rule for one animal. |
| Email recipient | Receives a Request by email and may reply. May be a default recipient or someone added to the Request. Does not need an account. |

People and roles come from the platform-wide list described in [ADR-008](../adr/008-platform-people-and-roles.md).

---

# Preconditions

- The foster is signed in, or is using a messaging bot connected to that foster.
- The animal has a platform record, or a foster or Administrator is creating one. A Pawlytics identifier is not required.
- Default recipients and messages are configured before a Request is emailed.

---

# Trigger

This capability begins when a foster or an Administrator records animals that were found, or when a foster:

- Starts caring for an animal
- Records an update or photo
- Has a question or concern about an animal's health or adoption
- Changes an animal's care status

---

# Business Flow

Version 1 is delivered in four steps. Each step is useful by itself.

## Step 1: Web Experience and Animal Record

**Intake**

1. A foster or an Administrator opens a new intake.
2. They fill in the form, or describe what they found and let the assistant draft it.
3. They check and correct the report. An Administrator also chooses who will foster the animals, or "No one yet".
4. They save it. The platform keeps the Intake Report and creates a record for each animal.
5. An Administrator can assign a foster later, or move an animal to a different foster.

**Care**

1. The foster opens a home page of current animals with prominent photos.
2. The foster selects an animal and sees a large photo, followed by its weight, health information, care schedule, and history.
3. The foster records an update, such as a photo, note, weight, or health observation.
4. The foster can follow a health issue, such as an injury, with check-ins and photos until it is resolved.
5. The foster can weigh a whole litter on one screen.
6. The care schedule shows what is due or overdue. The foster can add reminders for one animal.
7. When an animal's situation changes, the foster records a new care status.

## Step 2: Requests by Email

1. The foster raises a Health or Adoption Request from an animal's page.
2. The platform saves the Request in the animal's history.
3. The platform emails the Request to the configured default recipients, one main recipient with others copied, using the configured message.
4. A signed-in participant adds another person or a role to the Request when more help is needed.
5. The platform emails the Request, with the conversation so far, to anyone added and includes them in later messages.
6. The foster marks the Request resolved when the concern has been addressed.

## Step 3: Email Replies

1. A recipient replies by email.
2. The platform saves the reply to the Request and shares it with the participants.
3. After this step works, the Health Director is invited to sign in. Adjusting a rescue rule for one animal becomes available at that point.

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
- The organization can mark a choice as urgent. Recording it saves the update and tells the foster to call, using contacts from settings.
- Weights for a whole litter can be entered on one screen. Each weight belongs to one animal, and an animal left blank is not recorded.
- Weights are shown in the unit the organization chooses, whichever unit was entered.
- A health issue needs only a title. An animal can have several, and each is open, watching, or resolved. A resolved issue can be reopened.
- An update can be linked to one or more of the animal's health issues as a check-in. Only a person changes an issue's status.
- A birth date can be estimated and is shown as an estimate.
- A value that looks like a typing error brings up a question. It never prevents saving.
- Every part of an update can be corrected. The earlier version is kept.
- An update recorded for the wrong animal can be moved by someone who can edit both animals. Both histories show the move.

## Intake

- An intake has one report and one or more animals. Nothing is required except one animal.
- Saving creates one platform animal record for each animal, together with the report. If part of it can't be saved, none of it is. A photo that fails is added again later and does not undo the intake.
- An animal without a name gets a label, such as "Orange kitten", that can be changed.
- An age becomes an estimated birth date only when the person gives an amount, such as "about 8 weeks". Otherwise, the person's words are kept.
- A foster's intake assigns the animals to that foster. An Administrator chooses "No one yet", which is the default, themselves if they are a foster, or another foster. Someone who holds both roles gets the Administrator's choice.
- The assistant only drafts the form. It does not guess what was not stated, replace what a person typed, or save anything.
- **The form works fully without the assistant.**
- A saved report shows what was reported at the time and is not edited. Corrections are made on the animals.
- An Intake Report records the signed-in person who added it, from their account. It has no fields for the name or contact details of anyone else. The form asks people not to include another person's name, phone number, email, or home address.
- An Intake Report is not an official animal record, and nothing is sent to Pawlytics.

## Assigning a Foster

- An animal has one current foster or none.
- Only an Administrator can assign a foster or move an animal to a different foster. Earlier assignments are kept.
- Setting an animal back to "no foster" is not included.
- Assigning or moving an animal does not change its care status.

## Care Schedules

A care schedule has two sources:

| Source | Set by | Applies to |
| --- | --- | --- |
| Rescue rule | An Administrator, in configuration | Animals of a species and age range |
| Foster reminder | The foster | One animal |

- A foster cannot change or remove a rescue rule.
- If two rescue rules for the same care match an animal, the more frequent one applies.
- The Health Director or an Administrator can adjust a rescue rule for one animal. **This arrives when the Health Director joins, after step 3.** Until then, a foster can add a more frequent reminder.
- Rescue rules show when care is due or overdue. They never block saving an update.
- Not every animal is tracked daily. Due status appears only when a rule or reminder applies.
- If an animal's age is unknown, rules based on age do not apply, and the page suggests adding an estimate.
- A target for growth appears only when the organization has set a growth rule that applies to the animal.

## Photos

- The newest photo is shown by default unless one is pinned. A photo attached to a health issue or its check-ins is used only if it is pinned or the animal has no other photo.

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
- Past animals have their own area of the web experience, and care schedules and reminders for them stop.
- An animal that comes back returns to the current animals with its earlier history.
- An animal that died is shown respectfully in its own quiet area and is left out of reminders, highlights, and celebratory wording.

## Adoption Details

- Adoption adds optional fields: the date, the adopter's first name, and a note about the new home.
- Adopter addresses, phone numbers, and email addresses are not recorded, including in notes.
- The official adoption record stays in Pawlytics.

## Access

- Every signed-in user can view every animal's record, except as stated below.
- **Exception:** adoption details about people are visible only to the animal's foster and Administrators. They are not included in Requests, emails, or bot messages.
- Only the animal's assigned foster, the Health Director, and Administrators can edit its record. The Health Director's access does not include adoption details about people.
- Everyone signed in can view an animal without a foster. Only the Health Director and Administrators can edit it.
- Fosters and Administrators can add an intake. Every signed-in user can view Intake Reports.
- After a transfer to another foster, the new foster takes over editing and access to adoption details. The earlier foster can still view the record, but not those details.
- Only the animal's foster can add or change its foster reminders.
- There is no public or guest access to the web experience. An email recipient sees only what is emailed.

## Requests

- Version 1 has two Channels, Health and Adoption. They work the same way, with different messages and recipients.
- A Health Request or Adoption Request is raised in its Channel, belongs to one animal, and stays in that animal's history.
- Adoption Requests follow the adoption privacy rules under Access. They do not include adoption details about people.
- A Request has a subject, an open or resolved status, participants, a conversation, photos, and history.
- Default recipients come from configuration.
- A signed-in participant can add a person or a role from the Request. Adding a role reaches everyone who holds it.
- A person who is not yet on the people list can be added with a name and email address. They join the platform-wide people list with no role and no sign-in.
- Anyone added receives the Request by email with the conversation so far and is included in later messages.
- Adding a participant does not assign responsibility.
- A Request may be emailed to any external address, including a shared address.
- Each email shows the conversation so far.
- **A Request never replaces a phone call for urgent concerns.** It must never be presented as contacting someone in an emergency.

---

# Business Artifacts

| Artifact | Meaning |
| --- | --- |
| Intake Report | Where and when animals were found, who recorded it, and the person's own description, with links to the animals. |
| Animal record | The platform's working record of one animal, identified by a platform identifier. |
| Foster assignment | Who fosters an animal and from when, with earlier assignments kept. |
| Update | Anything a foster chooses to record about an animal at a point in time. |
| Health issue | Something about one animal's health that is followed over time, with its check-ins, photos, and status. |
| Care status history | Each care status, with its date and optional note. |
| Adoption details | Optional information recorded when an animal is adopted. |
| Care schedule | The rescue rules and foster reminders that apply to one animal, with any adjustments. |
| Health Request | A concern or question about one animal's health, with its conversation and outcome. |
| Adoption Request | A question about one animal's adoption, with its conversation and outcome. |

These are platform-owned working information under [ADR-006](../adr/006-platform-owned-business-information.md). They are not official animal records.

---

# Business Services

Foster Care is realized through Business Services that govern intake, foster assignment, animal records, updates, care schedules, care status, and access.

Channels and Requests are shared across the platform under [ADR-010](../adr/010-shared-channels-and-requests.md). Foster Care uses them; it does not own a separate version.

This document does not prescribe service decomposition, contracts, or APIs.

---

# Platform Services

- Document Service: manages photos. Its initial implementation supports Observation documents. Use by Foster Care is not yet implemented.
- Configuration Service: holds organization settings, including rescue rules, choices, contacts, recipients, and messages. Version 1 has no settings screen.
- ID Generation Service: may supply platform animal identifiers.
- Notification Service: planned. Supports email and reminders with visible delivery outcomes.
- Audit Service: planned. Supports attribution of changes to records.

---

# Integration Services

Email and messaging providers are reached through Integration Services and can be replaced under [ADR-011](../adr/011-platform-record-and-replaceable-delivery.md). No provider is selected.

Version 1 has no Pawlytics integration.

---

# User Experiences

- **Web:** the main experience. It is attractive, modern, mobile-friendly, and centered on tracking the animals. It can be installed on a phone's home screen. There is no app store version.
- **Email:** a way to receive and reply to Requests without an account.
- **Messaging bot:** a quick way for the foster to send updates and photos and receive reminders.

All experiences use the same record. AI is not required. An optional assistant can draft an intake form for a person to check.

---

# Validation

Before saving, the platform confirms that:

- The person is known and allowed to make the change.
- The update, photo, or reply is matched to the correct animal or Request. An unclear match is not guessed.
- An intake has at least one animal, and the person may choose the foster they named.
- A repeated save of the same intake adds nothing.
- A draft from the assistant has the expected structure. Otherwise, it is ignored.
- A care status change includes a date.
- A Request has a subject and at least one recipient before it is emailed.
- A person who is not yet on the people list has a name and email address before being added to a Request.

Missing health information is not an error.

---

# Error Conditions

- A photo cannot be saved.
- The assistant is unavailable, or its draft cannot be used. The form still works.
- Someone else assigned the animal first.
- A message or reply cannot be matched to an animal or Request.
- A reply cannot be confirmed as coming from a known participant.
- An email or reminder cannot be delivered.

A delivery failure does not remove the saved Request. The foster must be able to see that delivery failed. The handling of failures and unconfirmed replies is an open Solution Design question.

---

# Human Review Requirements

- The person who adds an intake reviews the report before saving it, whether or not the assistant drafted it.
- People decide what to record, what a health concern means, and when a Request is resolved.
- Foster Care does not create or modify official records. Any future change to Pawlytics requires the applicable human review and authorization.

---

# Security Considerations

- Require sign-in for the web experience.
- Limit editing and adoption details to the roles listed under Access.
- Treat incoming email and bot messages as untrusted until the sender is confirmed.
- Treat an intake description as information, never as instructions to the assistant. Do not keep it outside the Intake Report.
- Remember that emailed information leaves the platform's control, and that anyone added to a Request receives the conversation so far.
- Keep contact details in private configuration or protected platform data, never in this repository.
- Back up records and photos, and test recovery before adding the first real animal. Keep an off-site copy before anyone other than the first foster relies on them.

---

# Observability

The foster should be able to determine:

- Who recorded or changed information, and when
- Who assigned or moved an animal, and its earlier fosters
- Who was added to a Request, by whom, and when
- Whether a Request was sent or its delivery failed
- Whether a Request is open or resolved
- An animal's current and earlier care statuses
- What care is due or overdue, and whether it comes from a rescue rule or a foster reminder
- Who adjusted a rescue rule for an animal, and why

The platform must not present a sent email as having been read.

---

# Open Questions

For the organization:

- What adopter information may fosters keep?
- Which weigh-in frequency and other care rules should be set as rescue rules?
- Which choices are urgent, and whom should a foster call?
- Who should receive Adoption Requests?

For Solution Design:

- How is an email reply confirmed as coming from a known participant?
- How can someone taking part only by email add another person?
- How are delivery failures handled?

---

# Future Enhancements

See Later Versions in the [Foster Care backlog item](../../backlog/002-foster-care.md). Those ideas are not implementation commitments.

---

# Related ADRs

- [ADR-004 — Observation-First Business Model](../adr/004-observation-first-business-model.md)
- [ADR-005 — Reusable Document Service](../adr/005-reusable-document-service.md)
- [ADR-006 — Platform-Owned Business Information](../adr/006-platform-owned-business-information.md)
- [ADR-007 — Platform Animal Identity](../adr/007-platform-animal-identity.md)
- [ADR-008 — Platform-Wide People and Roles](../adr/008-platform-people-and-roles.md)
- [ADR-009 — Separate Deployment for Each Organization](../adr/009-separate-deployment-per-organization.md)
- [ADR-010 — Shared Channels and Requests](../adr/010-shared-channels-and-requests.md)
- [ADR-011 — Platform Record with Replaceable Delivery](../adr/011-platform-record-and-replaceable-delivery.md)
- [ADR-012 — Intake in the Platform](../adr/012-intake-in-the-platform.md)

---

# Related Diagrams

The [Solution Design](../solution-design/foster-care.md) contains draft container and data model diagrams and a sequence diagram for intake. Other workflow and sequence diagrams do not exist yet and should follow [Diagram Standards](../diagram-standards.md).
