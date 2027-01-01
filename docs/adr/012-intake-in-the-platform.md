# ADR-012: Intake in the Platform

## Status

Accepted on 2027-01-01

---

## Context

Field information has been captured through a conversation, with a separate form as a second way in, and published to a spreadsheet. None of these creates a platform animal record. A foster must enter the same animals again before caring for them, and the report is not connected to them.

Foster Care now holds animals, people, roles, and photos. It can also be used by someone who does not want to talk to an assistant.

[ADR-004](004-observation-first-business-model.md) separates field information from official records. It left open how a report would lead to an animal record.

---

## Decision

Intake becomes part of the Foster Care web experience and uses the platform database.

### The report and its animals

- Saving an intake saves one Intake Report and creates one platform animal record for each animal in it. Either everything is saved or nothing is.
- An Intake Report records the signed-in person who added it, from their account. It has no fields for the name or contact details of anyone else, and the form asks people to leave those out.
- An Intake Report is platform working information. It is not the organization's official animal record, and nothing is sent to Pawlytics.

### People

- A Foster can add an intake. The animals are assigned to that foster, with no choice to make.
- An Administrator can add an intake and chooses "No one yet", which is the default, themselves if they are a foster, or another foster. Someone who holds both roles gets the Administrator's choice.
- The existing roles are used. No new roles are needed.

### Animals without a foster

- An animal can have no foster. Everyone signed in can view it. Only an Administrator or the Health Director can change it.
- An Administrator can assign a foster later or move an animal to a different foster. Earlier assignments are kept. Setting an animal back to "no foster" is not included.

### The assistant

- An assistant can turn a person's description into a draft of the form. It is one helper, not a general chatbot.
- The person checks, corrects, and saves. The assistant never saves anything.
- The form works fully when the assistant is unavailable.

### Earlier tools

The spreadsheet, the separate chat page, and the separate form are retired after this works. Their records were test data and are not imported.

---

## Consequences

### Benefits

- Animals are entered once and are ready for care immediately.
- The report stays connected to its animals.
- Animals can be recorded before a foster is found.
- The organization does not depend on the assistant to record an intake.

### Tradeoffs

- Foster Care takes on work that comes before foster care, and every part of it must accept an animal without a foster.
- An animal record can exist for an animal that the organization never formally takes in.
- A draft can be wrong, so the person's check matters.
- Every signed-in person can read a report, including the person's own description. The form can ask people to leave out personal details, but cannot prevent them.

---

## Alternatives Considered

### Keep the separate tools and import from the spreadsheet

Rejected. Animals would still be handled twice, and a copy can disagree with its source.

### Let the assistant save the report

Rejected. It would remove the person's review and make intake depend on the assistant.

### Review every report before creating animals

Rejected for platform records. It would delay care, and a platform animal record is not an official record. Official records still need that review.

### Add an intake role

Rejected. The existing Foster and Administrator roles cover the people who do this.

---

## Relationship to Existing ADRs

- [ADR-004 — Observation-First Business Model](004-observation-first-business-model.md): still applies. An Intake Report is the platform's stored form of an Observation Report. The reporter's review before saving is unchanged, and saving takes the place of publishing. Creating a platform animal record is not creating an official one. Official records still need a later human process, which is not designed.
- [ADR-006 — Platform-Owned Business Information](006-platform-owned-business-information.md): the platform owns Intake Reports and assignments as working information.
- [ADR-007 — Platform Animal Identity](007-platform-animal-identity.md): each animal in a report gets a platform identifier. A Pawlytics identifier remains optional.
- [ADR-008 — Platform-Wide People and Roles](008-platform-people-and-roles.md): uses the existing roles. Foster Care defines what they may do.

## Related Documents

- [Foster Care](../capabilities/foster-care.md)
- [Solution Design: Intake](../solution-design/foster-care.md#intake)
- [Glossary](../glossary.md)
