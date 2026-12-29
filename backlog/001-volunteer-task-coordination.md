# 001 - Volunteer Task Coordination

## Status

Documentation

Discovery, Business Analysis, and Architecture Review are complete. The architectural direction is accepted. A Laundry-specific proof of concept is partially implemented, but the reusable capability is not complete and its full solution design has not been completed.

## Requested By

Organizational stakeholder

## Problem Statement

Juliet's House needs a lightweight way to coordinate volunteer-owned operational work and obtain coverage when volunteers are unavailable. Manual texting by the Task Coordinator works socially but creates administrative effort and limited visibility into coverage.

The capability should fit the existing volunteer model and remain simple for volunteers with varying levels of technical proficiency.

## Discovery Findings

- Laundry is the initial example of a broader Volunteer Task Coordination capability. It is generally ad hoc: laundry accumulates at the adoption center and needs a volunteer to wash and return it.
- Adoption-center cleaning is recurring. Substitute coverage for a particular occurrence must not change the normally responsible volunteer's recurring assignment.
- Adoption-fair setup and breakdown are additional examples the capability should support.
- Holiday fostering and animal custody may cross into future Foster Management; their behavior is outside this capability's scope.
- Pawlytics is not required.

## Business Analysis Outcomes

### Business Concepts

| Concept | Meaning |
| --- | --- |
| Task Type | An approved organizational type of volunteer work. |
| Task Schedule | Recurrence for work, when required; separate from a volunteer's recurring responsibility. |
| Task Occurrence / Task | A specific instance of work, either ad hoc or recurring. |
| Volunteer Commitment | Responsibility for a specific Task Occurrence. |
| Recurring Volunteer Commitment | A volunteer's normal recurring responsibility, when applicable. |
| Eligible Audience | The appropriate volunteers eligible for a Task and its coverage communications. |
| Task Coordinator | The role responsible for operational coordination and exceptions. |
| Task Discussion | Lightweight asynchronous discussion associated with a Task. |

Volunteers may create Tasks from approved Task Types when permitted; they do not define arbitrary Task Types or notification audiences. Temporary substitution changes responsibility for the affected occurrence only, preserving future recurring assignments.

### Coverage and Responsibility

- Coverage is derived from active Volunteer Commitments. A Task needs coverage when active Commitments fall below minimum required coverage. Target participation may be higher; unconfirmed staffing numbers remain undefined.
- Volunteers may withdraw. If required coverage is lost, the Task returns to a needs-coverage condition, the Eligible Audience can be notified, and the Task Coordinator has visibility. Withdrawal is not an urgent coverage event when sufficient coverage remains.
- Ordinary Tasks do not require volunteers to mark work complete. This trust-based capability coordinates responsibility and coverage rather than proof of work; the Task Coordinator handles operational exceptions.
- The Task Coordinator may assign, reassign, or remove volunteers; adjust Tasks and schedules; cancel Tasks; and override ordinary participation constraints when operationally necessary.
- Coordinator authority does not override identity, security, auditability, or historical integrity. Coordinator actions remain distinguishable from volunteer self-service; an assignment must not appear to be a volunteer self-commitment.
- Volunteer responsibility-changing self-service actions require explicit confirmation. Authorized coordinator assignments, reassignments, and removals do not require additional volunteer confirmation; they remain accurately attributed and auditable. Routine notification of an already authorized outcome requires no separate manual approval.

### Communication and Confirmation

- SMS is the preferred immediate operational channel and supports two-way interaction. Initial responsibility-changing SMS interactions are deterministic; volunteer self-service requires explicit confirmation before a Commitment is created. Numbered actions followed by confirmation are one example. Authorized coordinator actions follow the authority rules above.
- Inbound responses must establish unambiguous Task context. Unsupported, unrecognized, or ambiguous SMS must not change business state. A short human-friendly Task code is a candidate mechanism, not a selected design.
- Mobile-first web provides a richer Task experience and authoritative current Task state. Email may provide a durable secondary receipt for responsibility-changing transactions when available; every notification need not be duplicated across channels.
- Task and Commitment state are authoritative and separate from communication delivery state. Successful business transactions must not be rolled back because SMS or email fails; communication failures must be independently observable.
- Pending confirmation does not reserve capacity. Before changing state, the Business Service validates current authoritative Task state and determines acceptance atomically. When volunteers compete for the final available position, the first successfully accepted Commitment wins. Duplicate requests must not create duplicate Commitments.
- Task Discussion is asynchronous, not live chat or general-purpose messaging. Discussion does not change Task state: a message such as "I can take this" does not create a Commitment.

### Scheduling and Time

Tasks may be ad hoc or recurring. Schedules support changes over time, including effective-dated changes and temporary occurrence-specific adjustments.

There is no generic Task time-to-live (TTL): an uncovered Task does not expire merely because it has remained open. Task occurrence time, recruitment state, urgency, and technical SMS interaction expiration are separate concerns.

## Accepted Architectural Direction

- Volunteer Task Coordination is a reusable Business Capability implemented through Business Services, independent of any specific User Experience. Expected experiences are SMS, mobile-first web, and a Task Coordinator interface.
- The planned Notification Service is the reusable Platform Service direction for communication orchestration. The planned Audit Service supports auditable responsibility-changing actions. Business rules remain in Business Services.
- Provider-specific SMS and email communication belongs behind Integration Services. No Pawlytics dependency is introduced.
- AI is not required; the initial capability works deterministically. Future AI experiences may interpret intent and propose actions, but deterministic Business Services remain authoritative and responsibility-changing actions require explicit human confirmation.

This direction follows [ADR-001](../docs/adr/001-platform-first.md), [ADR-002](../docs/adr/002-reusable-business-services.md), and the service boundaries in [Architecture](../docs/architecture.md).

## Architecture Reconciliation Outcomes

- The architect approved clarification of [ADR-004](../docs/adr/004-observation-first-business-model.md): Observation-first governs the Observation capability and its relationship to future Intake. Task Coordination owns independent artifacts; existing Observation semantics remain unchanged.
- [ADR-006](../docs/adr/006-platform-owned-business-information.md) records approved platform ownership of business information created and managed by its own capabilities, distinct from supporting technical state and physical storage location. External Systems retain authority over assigned records; Pawlytics remains authoritative for official animal records. This does not establish ownership of a platform-wide volunteer identity directory.

## Deferred Decisions

Solution Design will determine service contracts, data models, interaction details and message wording, Task-code format, SMS interaction TTL, concurrency mechanisms, and delivery-failure handling. SMS and email providers, database, authentication mechanism, framework, hosting model, and other implementation technologies remain unselected.

Task Type staffing levels require confirmation where unknown. Future Foster Management and custody behavior remain outside this documentation pass.

## Next Steps

The [authoritative capability specification](../docs/capabilities/volunteer-task-coordination.md) now includes approved automatic closure, manual closure, cancellation, and historical Commitment preservation rules and links to supporting draft diagrams. Review these artifacts and confirm remaining Task Type-specific requirements before authorizing Solution Design.

This backlog item records the completed analysis and accepted direction; it is not the permanent detailed Business Capability specification. Architecture reconciliation is documented in ADR-004 and ADR-006. Laundry has a partial proof-of-concept implementation; the full reusable capability remains incomplete and requires further solution design and implementation.
