# Current Platform Context

This document provides a concise snapshot of the current implementation and accepted architectural state.

## Implemented and Tested

- Capture Field Observation
- Review Observation Report
- Publish Observation Report

## Implemented

- Knowledge Search

## Partially Implemented Platform Service

- Document Service

Document Service is a reusable Platform Service. An initial implementation supports Observation documents. Use by other capabilities is not yet implemented.

## Partially Implemented Proof of Concept

- Laundry is the first implemented use case within the reusable Volunteer Task Coordination capability. Sanitized workflow, frontend, Business Service SQL, and focused local tests are in [`implementation/`](../implementation/README.md). The source implements Laundry only and does not complete the accepted reusable capability.
- Focused local tests cover workflow structure and client behavior. They do not exercise a deployed system.
- Laundry is a proof of concept and is not approved for production use. Validation records are maintained privately.
- The current PoC consumes the Authentik `X-authentik-uid` header and stores role/eligibility permissions in the Business Service database. Traefik and Authentik are current deployment choices, not permanent platform dependencies; volunteers do not need n8n accounts. Business authorization remains in the Business Service.
- Reusable task types beyond Laundry, coordinator assignment/reassignment, Notification and Audit Services, and SMS/email delivery are not implemented. The full capability's solution design remains incomplete.

## Architecturally Accepted / Partially Implemented

- [Foster Care](../docs/capabilities/foster-care.md), the first slice of Foster Management. Version 1 is built for one foster's own use. The [Solution Design](../docs/solution-design/foster-care.md) is approved for step 1. Pieces 1a, 2, 1b, 3, and 4a are released and running on the server as of 2027-01-01 for one foster, from [`implementation/foster-care/`](../implementation/foster-care/README.md): sign-in, animals, photos, photo adjustment, updates, health issues, the desktop layout, and the weight chart. A redesign (piece 4c) is built but not released. [Intake](../docs/adr/012-intake-in-the-platform.md) (piece 4d) is designed but not built. Care status and care schedules are not built yet.
- Shared decisions that support it: [platform animal identity](../docs/adr/007-platform-animal-identity.md), [platform-wide people and roles](../docs/adr/008-platform-people-and-roles.md), [a separate deployment for each organization](../docs/adr/009-separate-deployment-per-organization.md), [Channels and Requests](../docs/adr/010-shared-channels-and-requests.md), [a platform record with replaceable delivery](../docs/adr/011-platform-record-and-replaceable-delivery.md), and [intake in the platform](../docs/adr/012-intake-in-the-platform.md).

## Not Implemented

- Update Animal
- Observation-to-Intake bridge, meaning the human process that leads to an official record
- Intake in Foster Care
- Pawlytics integration

## Observation Semantics

[ADR-004](../docs/adr/004-observation-first-business-model.md) governs the Observation capability and its relationship to future Intake. Observation Report is its primary artifact, not a universal platform artifact.

The implemented Observation interaction is:

```text
Capture Field Observation
    ↓
Review Observation Report
    ↓
Publish Observation Report
    ↓
Published Observation Report
```

Review Observation Report represents the reporter reviewing and confirming the information captured during the interaction.

Publish Observation Report publishes the confirmed Observation Report as organizational working information. Publication does not create an Intake or an official animal record in Pawlytics.

A separate future organizational review process will determine whether a published Observation Report becomes an Intake. That Observation-to-Intake bridge is not implemented.

[ADR-012](../docs/adr/012-intake-in-the-platform.md) accepts a different use of the word. "Intake" in Foster Care will save an Intake Report, the platform's stored form of an Observation Report, and create platform animal records. It does not create official records. It is not built, so the interaction above is still the current one.

## Accepted Ownership and Authorization

[ADR-006](../docs/adr/006-platform-owned-business-information.md) permits the platform to own business information created and managed by its own Business Capabilities. External Systems retain authority over records explicitly assigned to them. Physical storage location does not determine business authority.

Task Coordination may own Tasks, schedules, Commitments, Task Discussions, and Task-specific policies. Supporting technical state, including pending confirmations, SMS context, delivery state, audit evidence, and correlation identifiers, is distinct and may also be platform-managed. Task Coordination does not own a platform-wide volunteer identity directory. [ADR-008](../docs/adr/008-platform-people-and-roles.md) separately accepts one platform-wide list of people and roles, which is not implemented; Laundry keeps its own list until a later move.

Business Services govern business rules and state transitions. SMS, mobile web, and coordinator interfaces are separate User Experiences; deterministic SMS does not require AI. Notification and Audit remain planned Platform Services, and provider-specific communication belongs in Integration Services. The six-layer architecture and optional supporting-service dependencies remain unchanged.

Volunteer responsibility-changing self-service actions require explicit confirmation. Authorized Task Coordinators may assign, reassign, and remove volunteers without additional volunteer confirmation, with accurate attribution and auditability. Routine notification of an authorized outcome requires no separate manual approval. External official-record review and authorization and existing Observation publication controls remain required. Identity, security, auditability, and historical integrity remain protected.

## Current Persistence

Excel currently provides intermediate persistence and visualization for published Observation Reports.

The spreadsheet, the chat page, and the separate form will be retired after Intake in Foster Care works. Their records were test data and will not be imported.

Excel is an implementation mechanism, not the architectural system of record. The architecture must allow Excel to be removed or replaced without changing the Observation business capability model.

Pawlytics remains the authoritative system of record for official animal records and is a future downstream integration target.
