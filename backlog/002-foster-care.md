# 002 - Foster Care

## Status

Documentation

Architecture Review is complete, and the direction is accepted. Solution Design has not started, and nothing is implemented.

Accepted decisions are recorded in these documents:

- [Foster Care capability](../docs/capabilities/foster-care.md): the authoritative Version 1 rules
- [ADR-007 — Platform Animal Identity](../docs/adr/007-platform-animal-identity.md)
- [ADR-008 — Platform-Wide People and Roles](../docs/adr/008-platform-people-and-roles.md)
- [ADR-009 — Separate Deployment for Each Organization](../docs/adr/009-separate-deployment-per-organization.md)
- [ADR-010 — Shared Channels and Requests](../docs/adr/010-shared-channels-and-requests.md)
- [ADR-011 — Platform Record with Replaceable Delivery](../docs/adr/011-platform-record-and-replaceable-delivery.md)

## Requested By

A foster caregiver within the organization

## Summary

Foster Care is a private web experience that puts foster animals first. Each animal has a page with prominent photos, a timeline of updates, and its health information. A foster can raise a Health Request from the page when something needs attention.

It is the first slice of the Foster Management capability named in the [Vision](../docs/vision.md) and in Phase 2 of the [Roadmap](../docs/roadmap.md). It is part of the Volunteer Platform, not a separate product.

Version 1 is built for one foster's own use and is designed to extend to others. Its main product is an attractive, modern web page. Everything else supports it.

## Problem Statement

Fosters report on their animals mainly through text messages. Texting is quick and familiar, but:

- There is no lasting record. History is lost when a phone is replaced or messages are deleted.
- Information about one animal is spread across several conversations and people.
- Photos, weights, symptoms, and advice are not connected to each other or to the animal.
- Weights are recorded on a paper log that others cannot see.

### Why This Comes First

Foster Care is useful to a single foster from the first day and asks little of others. The approach is to use it for real animals, demonstrate its value, and expand based on what is learned.

## Goals

- Give the foster an attractive, modern web page that puts the animals first.
- Give each foster animal one lasting record.
- Make recording an update at least as easy as sending a text.
- Let a foster ask about a real concern, with the conversation kept in the animal's history.
- Let others help by email without needing an account.
- Establish shared platform parts that Task Coordination can later reuse.
- Learn from real use before adding functionality.

## Concept

| Concept | Meaning |
| --- | --- |
| Animal Page | The animal's photos, status, timeline, and health information in one place. |
| Update | Anything a foster chooses to record about an animal at a point in time. |
| Care Status | Whether an animal is in care or how it left care, with earlier statuses kept. |
| Channel | An area for raising Requests, such as Health or Laundry, with an owner, message, default recipients, and tracking rules. |
| Request | A question or concern raised in a Channel, with a subject, status, participants, conversation, photos, and history. |
| Health Request | A Request about an animal's health. It stays in that animal's history. |
| Participant | A person or role added to a Request. |

"Request" replaces the earlier working term "Incident". Definitions are in the [Glossary](../docs/glossary.md).

### Working Rules

The [capability document](../docs/capabilities/foster-care.md) contains the full rules. The main ones are:

- **Everything is optional.** A foster may record a weight, a photo, a note, or nothing more. No health field blocks saving.
- **Blank means "not recorded," never "normal."**
- **All signed-in users can view every animal.** Editing an animal's record is limited to its assigned foster, the Health Director, and Administrators.
- **Adoption details about people are an exception.** Only the animal's foster and Administrators can see them.
- **Leaving care never deletes a record.** Past animals move to their own area, and reminders for them stop.
- **An animal that died is shown respectfully.** It is left out of reminders, highlights, and celebratory wording.
- **The web experience requires sign-in.** There is no public or guest access. A Request can be emailed to someone without an account, who sees only what is emailed.
- **A Request is not a Task.** A Request may later lead to a Task, such as transport to a veterinarian.
- **Signed-in participants can add others to a Request.** They can add a person or a role, including someone not yet on the people list. Anyone added receives the conversation so far by email. This does not give them an account or sign-in access.
- **Adding someone to a Request does not assign responsibility.**
- **The platform does not diagnose** or replace veterinary advice.
- **Urgent concerns still require a phone call.** A Request must never be presented as contacting someone in an emergency.

### Roles

| Role | Responsibility |
| --- | --- |
| Foster | Maintains the record for assigned animals, raises Requests, and views all animals. |
| Health Director | Reviews and responds to Health Requests and may update any animal's record. |
| Administrator | Manages people, access, and settings. |

## Version 1

### Included, in Build Order

Each step is useful by itself.

1. **Web experience and animal record**
   - A home page of the foster's animals with prominent photos
   - An Animal Page with a large photo, short status, and a timeline of photos and updates
   - The newest photo shown by default unless one is pinned
   - Health data, including weight history, available but secondary
   - A care status for each animal: in care, adopted, transferred to another foster, returned to the rescue, or died
   - A separate area for past animals
   - Optional adoption fields: date, adopter first name, and a note about the new home
   - A mobile-friendly design
2. **Health Requests** by email
   - Default recipients that come from configuration
   - A way for a signed-in participant to add a person or a role, with a role reaching everyone who holds it
   - A way to add someone not yet on the people list with a name and email address, without giving them an account or sign-in access
   - An email with the conversation so far to anyone added, who is then included in later messages
3. **Email replies** saved to the Request and shared with its participants
4. **Messaging bot** that lets the foster send updates and photos and receive reminders

The foster is the only signed-in user at first. The Health Director is invited after step 3 works. Settings are held in configuration, with no settings screen.

Short video is included only if time allows.

### Not Included

- Channels other than Health
- Ownership, hand-off, escalation, and read status
- Follow and mute options
- A personal "Needs me" list
- General-purpose chat
- Pawlytics integration
- Guest or public access to the web experience
- Settings screens and self-service invitations
- Adoption features beyond the care status and optional fields above
- Adopter addresses, phone numbers, or email addresses
- AI features

### First-Use Experience

The foster's web experience comes first. It should be something the foster wants to open because it shows the animals well.

The Health Director's first visit also matters:

- The first request is a real, non-urgent question, not a demonstration.
- Replying by email works without signing in.
- When invited to sign in, the link opens directly to the Request on a phone and takes minimal effort.

### Success Measures

- The foster keeps using the record for four weeks without returning to notes or text messages.
- The Health Director replies within the Request, by email or on the web, instead of by text.
- The Health Director asks to add another person.

If either person returns to texting, find out why before adding functionality.

## Plan for This Week

Work follows documentation, then design, then build. The week of 2026-12-29 is a target, not a commitment.

| Step | Outcome |
| --- | --- |
| 1. Documentation | The accepted decisions and Version 1 rules are reviewed and committed. |
| 2. Architecture Review | Complete. See the ADRs under Status. |
| 3. Solution Design: experience | Mockups of the home page and Animal Page are reviewed by the foster on a phone and a computer. |
| 4. Solution Design: technical | A small design covers the data, sign-in, photo storage, and backup. Email and messaging are designed before their build steps. |
| 5. Build: web experience and animal record | The home page, Animal Pages, updates, photos, and care status work for one foster's real animals. |
| 6. Build: Health Requests | A Request can be raised, emailed to default recipients, and resolved. A signed-in participant can add a person or a role, and anyone added receives the conversation so far and later messages. |
| 7. Build: email replies | Replies are saved to the Request and shared with its participants. |
| 8. Invite | The Health Director is invited to sign in, using one real, non-urgent Request. |
| 9. Build: messaging bot | The foster can send updates and photos and receive reminders. |

If time runs short, complete steps 1 through 5. The animal record is useful without Requests. Test restoring a backup before anyone other than the first foster relies on the record.

## Platform Fit

The capabilities support one animal's journey:

```text
Intake  ->  Foster Care  ->  Adoption
   \            |             /
    Volunteer Task Coordination
```

Each capability should be useful alone and share common platform parts.

| Shared part | Current position | Use in Foster Care |
| --- | --- | --- |
| People and roles | One platform-wide list is accepted in [ADR-008](../docs/adr/008-platform-people-and-roles.md). The Laundry proof of concept still keeps its own list. | Use the platform-wide list. Laundry moves to it at a later date. |
| Animal identity | Accepted in [ADR-007](../docs/adr/007-platform-animal-identity.md), not implemented. | Give each animal a platform identifier, with an optional Pawlytics identifier. |
| Channels and Requests | Accepted in [ADR-010](../docs/adr/010-shared-channels-and-requests.md), not implemented. | Build the Health Channel first so that other areas can reuse the approach. |
| Document Service | Described in [ADR-005](../docs/adr/005-reusable-document-service.md). An initial implementation supports Observation documents. | Extend for animal photos and, later, video. |
| Notification Service | Planned, not implemented. | Build only the email and reminders Version 1 needs, in a form Task Coordination can reuse. |
| Configuration Service | Established. | Hold organization settings. |

Pawlytics remains authoritative for official animal records, including adoptions. Foster Care owns the updates, photos, and Health Requests created within it, consistent with [ADR-006](../docs/adr/006-platform-owned-business-information.md). Any future Pawlytics communication belongs behind the integration layer described in [ADR-003](../docs/adr/003-dedicated-graphQL-integration-layer.md).

No Pawlytics access is currently available. The prototype will use mock official-record data, ideally based on the field names and accepted values in the published Pawlytics import templates.

## Later Versions

Each addition should answer a need shown through use.

### More People

| Capability | Build when |
| --- | --- |
| Invite people to sign in from within the platform | The Health Director or an Administrator wants to give someone sign-in access. |
| Ownership and hand-off | More than one person handles Requests. |
| Named backup for a role | A role is shared or delegated. |
| Follow and mute options | Participants receive more messages than they need. |
| "Needs me" list for Requests and Tasks | Someone has several open items. |
| Read status | Fosters are unsure whether a Request was seen. |
| Create a Task from a Request | Task Coordination is in use. |

The preferred direction is a conversation with one responsible owner, not a formal help-desk ticket. Adding someone makes them a participant. Handing off changes the owner.

### Richer Animal Pages

- An AI health summary based only on recorded entries. It shows the dates of those entries and never diagnoses.
- Photo rotation and filters

### More Channels

- Other Channels, such as Laundry
- A General Channel
- Settings that a Channel owner can change

### Organizational Use

- Weigh-in schedules with due and overdue indicators
- Growth and symptom guidance, with prompts on whom to contact
- Arrival, quarantine, and end-of-foster checklists
- Adoption readiness
- Settings managed by an Administrator
- Pawlytics integration
- Limited guest sharing, if a need appears

### Support for Another Organization

A sister organization may use the platform. Under [ADR-009](../docs/adr/009-separate-deployment-per-organization.md), each organization has its own deployment and data. Rules, choices, contacts, checklists, messages, units, and branding are organization settings.

## Discovery Findings

The organization's foster guide and feline weight log were reviewed.

- The guide calls for daily weighing. Kittens up to three months are weighed twice daily, and older kittens once daily.
- Expected gain is approximately 0.5 oz, or 10-15 grams, per day.
- The guide defines stool types, warning signs, contacts by topic, an arrival checklist, and adoption requirements.
- It lists what a foster should include when reporting a concern: the animal's name, what is happening, when it started, symptoms, photos or video, and what has been tried. This is a natural outline for a Health Request.

Confirm these rules with the organization before the platform presents related guidance: weigh-in frequency, non-emergency illness contact, when diarrhea is urgent, and minimum adoption weight.

Published Pawlytics help material suggests that its access roles cannot limit a foster to assigned animals. That material is undated and should be confirmed.

Existing open-source tools for tasks, help desks, team chat, and notifications were considered briefly. Using one as the record would separate the conversation from the animal, so Requests are built into the platform. See [ADR-010](../docs/adr/010-shared-channels-and-requests.md) and [ADR-011](../docs/adr/011-platform-record-and-replaceable-delivery.md). A dedicated notification product may be reconsidered later.

## Open Questions

Architecture Review is complete. These questions remain open.

### Organization

- What adopter information may fosters keep?
- The care rules listed under Discovery Findings

### Solution Design

- Application approach and database, including whether to reuse the Laundry approach
- Sign-in method that is simple for occasional users
- Photo and video size limits, storage, retention, and backup
- How to confirm that an email reply is from a known participant
- How someone taking part only by email can add another person
- How to handle delivery failures for email and messaging
- Which reminders Version 1 sends, and when
- How changes to health records are attributed and audited
- Who can edit a record and see its adoption details after an animal is transferred to another foster

No technologies are selected by this item.

## Risks

| Risk | Response |
| --- | --- |
| Building more than people will use | Build in order, keep each step useful by itself, and add only what use demonstrates. |
| The web experience feels like a form instead of a page about the animals | Review mockups with the foster before building. |
| Adoption takes time | Deliver value to one foster first and ask little of others. |
| Difficult sign-in discourages the Health Director | Let the Health Director reply by email first. Test the full email-to-Request path on a phone before inviting anyone. |
| An urgent concern waits in the platform | Direct urgent concerns to a phone call. |
| Nobody acts on a Request because everyone assumes someone else will | State that adding someone does not assign responsibility. Add ownership when more people take part. |
| An email reaches the wrong person or is forwarded | Use configured default recipients, make clear that anyone added receives the conversation so far, and keep adoption details out of Requests and emails. |
| A false or unmatched reply enters an animal's history | Decide how replies are confirmed before building step 3. |
| An email or reminder is not delivered | Decide how failures are shown before relying on delivery. |
| Loss of the only record | Back up records and photos, and test recovery. |
| Exposure of private information | Require sign-in, limit who sees adoption details, and keep personal details out of this repository. |

## Repository Privacy

This repository is publicly mirrored. Use roles rather than personal names in documentation, source, sample data, and configuration. Do not commit phone numbers, email addresses, home addresses, animal photos, or real health records. Contact details belong in private configuration.

## Next Steps

1. Review and commit the ADRs, capability document, and related updates.
2. Begin Solution Design with the experience: create mockups of the home page and Animal Page, and review them with the foster.
3. Complete the technical design for step 1 of Version 1.
4. Add workflow and sequence diagrams as the design is settled.
5. Ask the organization to answer its open questions.
