# 002 - Foster Care

## Status

Discovery

Concept agreed 2026-12-29. Architecture Review has not started. Nothing in this item is accepted architecture, and no solution design or implementation exists.

## Requested By

A foster caregiver within the organization

## Summary

Foster Care is a private, login-only record of each animal in foster care. A foster keeps photos, health information, and updates on the animal's page, and can bring the Health Director into a conversation when something needs attention.

It is the first slice of the Foster Management capability named in the [Vision](../docs/vision.md) and in Phase 2 of the [Roadmap](../docs/roadmap.md). It is part of the Volunteer Platform, not a separate product.

The first release is deliberately small: one foster, that foster's animals, and the Health Director.

## Problem Statement

Fosters report on their animals mainly through text messages. Texting is quick and familiar, but:

- There is no lasting record. History is lost when a phone is replaced or messages are deleted.
- Information about one animal is spread across several conversations and people.
- Photos, weights, symptoms, and advice are not connected to each other or to the animal.
- Weights are recorded on a paper log that others cannot see.

### Why This Comes First

Foster Care is useful to a single foster from the first day and asks little of others. The approach is to use it for real animals, demonstrate its value, and expand based on what is learned.

## Goals

- Give each foster animal one lasting, shared record.
- Make recording an update at least as easy as sending a text.
- Let a foster ask the Health Director about a real concern, with the history already attached.
- Establish shared platform parts that Task Coordination can later reuse.
- Learn from real use before adding functionality.

## Concept

| Concept | Meaning |
| --- | --- |
| Animal Page | The animal's profile, photos, and health history in one timeline. |
| Update | Anything a foster chooses to record about an animal at a point in time. |
| Incident | A health concern about an animal, with photos, comments, participants, and an open or resolved status. |
| Participant | A person brought into an Incident. |

These are working terms. They should be added to the Glossary only after the direction is accepted.

### Working Rules

- **Everything is optional.** A foster may record a weight, a photo, a note, or nothing more. No health field blocks saving.
- **Blank means "not recorded," never "normal."**
- **All signed-in users can view every animal.** Editing an animal's record is limited to its assigned foster, the Health Director, and Administrators.
- **Access is internal only.** There is no public or guest access.
- **An Incident is not a Task.** An Incident may later lead to a Task, such as transport to a veterinarian.
- **The platform does not diagnose** or replace veterinary advice.
- **Urgent concerns still require a phone call.** Creating an Incident must never be presented as contacting someone in an emergency.

### Roles

| Role | Responsibility |
| --- | --- |
| Foster | Maintains the record for assigned animals, opens Incidents, and views all animals. |
| Health Director | Reviews and responds to Incidents and may update any animal's record. |
| Administrator | Manages people, access, and settings. |

## Version 1: Prototype

### Included

1. Sign-in for two people: one foster and the Health Director
2. Animal Pages for that foster's animals
3. Updates with weight, notes, health observations, and photos
4. A timeline and weight history for each animal
5. Incidents with photos, comments, and open or resolved status
6. An "Ask the Health Director" action that sends an email with a short summary and a link to the Incident

Short video is included only if time allows.

An Incident should hold a list of participants from the start, even though Version 1 needs only one. This avoids rework when more people join.

### Not Included

- Role-based tagging, delegates, hand-offs, escalation, and read status
- A personal "Needs me" list
- SMS, push notifications, and general-purpose chat
- Pawlytics integration
- Guest or public sharing
- Settings screens and self-service invitations
- Adoption features
- AI features

### First-Use Experience

The Health Director's first visit matters more than any additional feature:

- The email link opens directly to the Incident on a phone.
- Signing in takes minimal effort.
- The first request is a real, non-urgent question, not a demonstration.

### Success Measures

- The foster keeps using the record for four weeks without returning to notes or text messages.
- The Health Director replies within the Incident instead of by text.
- The Health Director asks to add another person.

If either person returns to texting, find out why before adding functionality.

## Plan for This Week

Work follows documentation, then design, then build. The week of 2026-12-29 is a target, not a commitment.

| Step | Outcome |
| --- | --- |
| 1. Documentation | This item is reviewed. Outstanding documentation changes in this repository are reviewed and committed. |
| 2. Architecture Review | The platform fit and the decisions below are accepted or revised. |
| 3. Solution Design | A small design covers the data, sign-in, photo storage, and email notification. |
| 4. Build: animal record | Animal Pages, Updates, and photos work for one foster's real animals. |
| 5. Build: Incident | An Incident can be opened, discussed, and resolved, and the email link works. |
| 6. Invite | The Health Director is invited using one real, non-urgent Incident. |

If time runs short, complete steps 1 through 4. The animal record is useful without Incidents. Test restoring a backup before anyone other than the first foster relies on the record.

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
| Identity and access | The Laundry proof of concept keeps its own list of people and permissions. | Needs a shared approach. Avoid creating a second separate list. |
| Document Service | Described in [ADR-005](../docs/adr/005-reusable-document-service.md). An initial implementation supports Observation documents. | Extend for animal photos and, later, video. |
| Notification Service | Planned, not implemented. | Build only a small email notification that Task Coordination can reuse. |
| Comments | Task Discussion is defined for Task Coordination but not established as a platform-wide capability. | Consider a common approach for Incidents and Tasks. |
| Configuration Service | Established. | Hold organization-specific rules and choices. |
| Animal reference | Not defined. | Needs a platform identifier with an optional Pawlytics identifier. |

Pawlytics remains authoritative for official animal records. Foster Care would own the updates, photos, and Incidents created within it, consistent with [ADR-006](../docs/adr/006-platform-owned-business-information.md). Any future Pawlytics communication belongs behind the integration layer described in [ADR-003](../docs/adr/003-dedicated-graphQL-integration-layer.md).

No Pawlytics access is currently available. The prototype will use mock official-record data, ideally based on the field names and accepted values in the published Pawlytics import templates.

## Later Versions

Each addition should answer a need shown through use.

### Version 2: More People

| Capability | Build when |
| --- | --- |
| Invite people from within the platform | The Health Director or an Administrator wants to add someone. |
| Tag additional people in an Incident | A second reviewer is needed. |
| Ownership and hand-off | More than one person handles Incidents. |
| Tag a role, with a named backup | A role is shared or delegated. |
| "Needs me" list for Incidents and Tasks | Someone has several open items. |
| Read status | Fosters are unsure whether a request was seen. |
| Create a Task from an Incident | Task Coordination is in use. |

The preferred direction is a conversation with one responsible owner, not a formal help-desk ticket. Tagging adds a participant. Handing off changes the owner.

### Version 3: Organizational Use

- Weigh-in schedules with due and overdue indicators
- Growth and symptom guidance, with prompts on whom to contact
- Arrival, quarantine, and end-of-foster checklists
- Adoption readiness
- Settings managed by an Administrator
- Pawlytics integration
- Limited guest sharing, if a need appears

### Support for Another Organization

A sister organization may use the platform. Schedules, health choices, guidance, contacts, checklists, units, and branding should therefore be configurable rather than fixed.

The current preference is a separate deployment for each organization, which keeps data apart and simplifies handoff. This needs an architecture decision because existing documentation assumes one organization.

## Discovery Findings

The organization's foster guide and feline weight log were reviewed.

- The guide calls for daily weighing. Kittens up to three months are weighed twice daily, and older kittens once daily.
- Expected gain is approximately 0.5 oz, or 10-15 grams, per day.
- The guide defines stool types, warning signs, contacts by topic, an arrival checklist, and adoption requirements.
- It lists what a foster should include when reporting a concern: the animal's name, what is happening, when it started, symptoms, photos or video, and what has been tried. This is a natural outline for an Incident.

Confirm these rules with the organization before the platform presents related guidance: weigh-in frequency, non-emergency illness contact, when diarrhea is urgent, and minimum adoption weight.

Published Pawlytics help material suggests that its access roles cannot limit a foster to assigned animals. That material is undated and should be confirmed.

Existing open-source tools for tasks, help desks, team chat, and notifications were considered briefly. Using one for Incidents would separate the conversation from the animal's record, so the current preference is a small built-in Incident. A dedicated notification product may be reconsidered later.

## Decisions Needed

### Architecture Review

1. Is Foster Care accepted as the first slice of Foster Management?
2. How does the platform identify an animal independently of Pawlytics?
3. How are people and roles shared across capabilities?
4. How will the platform support more than one organization?
5. Should comments become a shared capability?

### Solution Design

- Application approach and database, including whether to reuse the Laundry approach
- Sign-in method that is simple for occasional users
- Photo and video size limits, storage, retention, and backup
- Email delivery and handling of failed notifications
- How changes to health records are attributed and audited

No technologies are selected by this item.

## Risks

| Risk | Response |
| --- | --- |
| Building more than people will use | Keep Version 1 to two people and add only what use demonstrates. |
| Adoption takes time | Deliver value to one foster first and ask little of others. |
| Difficult sign-in discourages the Health Director | Test the full email-to-Incident path on a phone before inviting anyone. |
| An urgent concern waits in the platform | Direct urgent concerns to a phone call. |
| Loss of the only record | Back up records and photos, and test recovery. |
| Exposure of private information | Require sign-in and keep personal details out of animal records and this repository. |

## Repository Privacy

This repository is publicly mirrored. Use roles rather than personal names in documentation, source, sample data, and configuration. Do not commit phone numbers, email addresses, home addresses, animal photos, or real health records. Contact details belong in private configuration.

## Next Steps

1. Review this item and correct the concept or scope.
2. Complete Architecture Review and record accepted decisions as ADRs.
3. After acceptance, update the Vision, Architecture, Roadmap, and Glossary, and write the capability document and diagrams.
4. Begin Solution Design for Version 1 only.
