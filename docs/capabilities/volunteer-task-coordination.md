# Volunteer Task Coordination

## Purpose

Define the authoritative Business Capability specification for coordinating volunteer-owned operational work at Juliet's House. Volunteers and coordinators establish responsibility, maintain required coverage, and respond to changes without relying on manual group-text coordination.

This specification develops the accepted conclusions in the [Volunteer Task Coordination backlog](../../backlog/001-volunteer-task-coordination.md) into business behavior and service boundaries. It does not define technical Solution Design.

## Status

Architecturally accepted. A Laundry-specific proof of concept is partially implemented; it does not implement the full reusable capability described here. Reusable Task Types beyond Laundry, coordinator assignment and reassignment, Notification Service, Audit Service, and SMS/email integrations are not implemented. The full capability's solution design remains incomplete.

---

## Audience

- Volunteers and Task Coordinators
- Organizational stakeholders and business analysts
- Architects and developers
- Future maintainers

---

# Business Goal

Reduce coordination effort and make responsibility and coverage visible while preserving a simple, trust-based volunteer model suitable for varying levels of technical proficiency.

Initial use cases are ad hoc Laundry collection, washing, and return, and recurring adoption-center cleaning with substitute coverage. Adoption-fair setup and breakdown are additional examples. Other approved Task Types use the same capability and business rules rather than requiring separate coordination workflows for each type.

The capability coordinates responsibility and coverage, not proof that work was performed.

---

# Actors

## Volunteer

Views relevant Tasks, commits to or withdraws from responsibility, and participates in Task Discussion. An authorized volunteer may create Tasks from approved Task Types.

## Task Coordinator

Owns operational coordination and exceptions. Authorized coordinators may assign, reassign, or remove volunteers; adjust Tasks and schedules; manually close or cancel Tasks; and override ordinary participation constraints when operationally necessary.

## Authorized Organizational Administration

Controls approved Task Types and Eligible Audiences. This describes an organizational responsibility without prescribing a new technical role or assuming that all volunteers or coordinators hold this authority.

---

# Preconditions

- Task creation uses an approved Task Type and an authorized initiating actor or an established Task Schedule.
- Actions on existing Tasks have unambiguous Task context and sufficient current information to validate the requested action.
- Responsibility-changing actions establish the acting person's identity and authority; volunteer self-service additionally requires explicit confirmation.
- Applicable eligibility, coverage, and participation constraints are available for evaluation. Unconfirmed staffing quantities are not supplied by this specification.

Ad hoc Tasks do not require a Task Schedule or a Recurring Volunteer Commitment. Task Coordination does not require an Observation Report or Pawlytics integration.

---

# Trigger

Coordination begins or changes when:

- An authorized person identifies operational work, such as accumulated laundry.
- Recurring work becomes due for coordination under a Task Schedule.
- A volunteer requests a Commitment or withdrawal.
- A recurring volunteer becomes unavailable for a particular occurrence.
- A coordinator intervenes, adjusts work, closes or cancels a Task, or handles an operational exception.
- A scheduled occurrence has passed and its appropriate occurrence end boundary, when defined, permits automatic closure.
- A participant adds Task Discussion without requesting a business-state change.

---

# Business Flow

1. Establish a Task from an approved Task Type, either ad hoc or in the context of a recurring Task Schedule.
2. Determine the applicable Eligible Audience, minimum required coverage, target participation, and participation constraints.
3. Make current Task information and coverage needs available through authorized User Experiences.
4. Collect a volunteer's explicitly confirmed action or an authorized coordinator action. Distinguish the acting person from the volunteer receiving responsibility.
5. Validate current authoritative Task state, eligibility, authority, and capacity. Accept responsibility changes atomically and avoid duplicate Commitments.
6. For open Tasks, derive coverage from active Volunteer Commitments. Where withdrawal or another change loses required coverage, initiate appropriate coverage notifications and make the exception visible to the Task Coordinator. Closed and canceled Tasks do not resume recruitment.
7. Record attributable business outcomes and initiate applicable communications. Delivery failures are observable separately and do not reverse accepted transactions.
8. Continue coordination through substitutions and schedule or responsibility changes. Automatic or authorized manual closure, or authorized cancellation, ends recruitment and prevents new Commitments while preserving history. Cancellation notifies affected volunteers; routine automatic closure requires no notification.

These steps describe organizational behavior, not a mandatory implementation sequence for every action.

---

# Business Rules

## Task Creation and Eligibility

- Task Types and Eligible Audiences are administratively controlled. Ordinary volunteers cannot define arbitrary Task Types or notification groups.
- Authorized volunteers may create Tasks only from approved Task Types.
- Eligibility determines who may participate under business policy. Communication preferences determine how a person receives communications; preferences do not grant eligibility or establish responsibility.

## Coverage and Commitments

- A Volunteer Commitment establishes responsibility for a specific Task Occurrence.
- Coverage is derived from active Volunteer Commitments, including responsibility established by authorized coordinator assignment.
- An open Task needs coverage when active Commitments fall below minimum required coverage. Closed and canceled Tasks do not accept new Commitments or initiate coverage recruitment.
- Target participation may exceed minimum required coverage. Falling below target alone does not mean required coverage has been lost.
- Minimum coverage and target participation do not by themselves define a maximum capacity. Applicable capacity policy must be confirmed without inventing staffing quantities.
- Pending confirmation neither establishes a Commitment nor reserves capacity.
- Before acceptance, the Business Service validates eligibility, current Task state, and applicable capacity. Competing requests are resolved atomically: the first successfully accepted Commitment for the final available position wins.
- Duplicate requests must not create duplicate Commitments. An outdated confirmation does not bypass validation of current state.

## Withdrawal and Substitution

- Volunteers may withdraw through authorized experiences with explicit confirmation.
- Withdrawal changes the affected Commitment and causes coverage to be recalculated.
- If coverage falls below minimum while the Task remains open, the Task needs coverage, appropriate Eligible Audience notifications are initiated, and the coordinator has visibility into the exception. Closure or cancellation takes precedence over recruitment.
- If required coverage remains satisfied, withdrawal does not trigger an urgent recruitment broadcast.
- A temporary substitute assumes responsibility for the affected occurrence only. Substitution does not rewrite the normal volunteer's future recurring assignment.

## Coordinator Intervention

Authorized coordinators may exercise the actions described under Actors without additional volunteer confirmation for assignments, reassignments, or removals. An assignment is attributed to the coordinator, not represented as volunteer self-commitment.

Overrides of ordinary participation constraints must remain attributable and auditable. They cannot override identity, security, auditability, or historical integrity. Current Task state and the actor's authority still require validation.

## Recurring Work

Task Schedule defines when work recurs; Recurring Volunteer Commitment defines a volunteer's normal recurring responsibility. Neither concept replaces the occurrence-specific Volunteer Commitment.

Distinguish the following changes:

| Change | Business meaning |
| --- | --- |
| Schedule change | Changes when recurring work is expected, including effective-dated changes. |
| Occurrence-specific adjustment | Changes a particular Task without implicitly changing its recurring schedule. |
| Temporary substitution | Changes responsibility for one occurrence without changing future recurring responsibility. |
| Recurring responsibility change | Changes the normal ongoing volunteer responsibility rather than substituting for one occurrence. |

Changes must preserve historical integrity. Recurrence algorithms, occurrence materialization horizons, and storage formats are outside this specification.

## Task Lifecycle

Creation establishes an occurrence of operational work. Its coverage condition reflects active Commitments and can change as volunteers commit, withdraw, or are assigned or removed. Sufficient coverage means responsibility is covered; it is not evidence of completed work.

### Automatic Closure

A Task may close automatically after its scheduled occurrence has passed. When an occurrence end boundary is defined, automatic closure must use that appropriate boundary. Not every Task has a fixed duration or scheduled end; no arbitrary end or expiration is inferred for an ad hoc Task without one.

Automatic closure ends recruitment and prevents new Volunteer Commitments, whether or not minimum coverage was reached. It does not establish that work was performed, completed, or verified. Routine automatic closure requires no notification.

### Manual Closure and Cancellation

An authorized Task Coordinator may close a Task manually. Manual closure ends recruitment and prevents new Commitments; it is not proof that work was performed.

An authorized Task Coordinator may cancel a Task. Cancellation ends recruitment, prevents new Commitments, and notifies affected volunteers through appropriate communication channels. Cancellation is distinct from closure, withdrawal, and loss of coverage; it does not erase the Task or its historical Commitments.

### History and Operational Exceptions

Closure and cancellation preserve volunteer responsibility, commitment source, relevant changes, coordinator actions, timestamps, and audit evidence. Historical Commitments are not new active recruitment opportunities. Coverage notifications and recruitment cease for closed and canceled Tasks; historical coverage shortfalls do not reopen recruitment.

The organization must be able to determine whether a Task satisfied its applicable minimum coverage requirement when its occurrence ended. This historical coverage outcome remains observable after closure or cancellation, where applicable, separately from current Task lifecycle state and historical volunteer responsibility. An occurrence that ended uncovered must not appear successfully covered merely because the Task is now Closed. None of these distinctions establishes actual work completion, which this capability does not verify. For Tasks without a defined occurrence end, no arbitrary end boundary or coverage outcome is inferred.

Task Coordinators may handle operational exceptions. The initial capability does not introduce automatic escalation, repeated reminders, or mandatory completion verification. Communication delivery remains independent of business state: notification failure does not reverse closure or cancellation.

Ordinary Tasks do not require volunteers to mark them complete, and no completion-verification workflow is introduced. Uncovered Tasks do not expire merely because they have remained open. Occurrence time, recruitment state, urgency, operational closure, and technical SMS interaction expiration are separate concerns.

## Task Discussion

Discussion is lightweight, asynchronous, and associated with a Task. Posting a message does not change Task or Commitment state. A statement such as "I can take this" is not a Commitment; responsibility changes use the confirmed business action.

This capability does not define general-purpose messaging, real-time chat, presence, or attachments.

## Communication and Business State

- SMS is the preferred immediate operational channel and supports deterministic two-way interaction.
- Responsibility-changing volunteer actions require explicit confirmation. Numbered actions followed by confirmation are a possible interaction, not a mandated message template.
- Inbound interaction must establish unambiguous Task context. Unsupported, unrecognized, or ambiguous input must not change business state or be resolved by guessing.
- Mobile web presents authoritative current Task state and richer interaction. It consumes Business Services rather than becoming a separate authority.
- Email may provide durable transaction receipts when available. Every notification need not be duplicated across SMS and email.
- Communication delivery state is separate from Task and Commitment state. Failed SMS or email delivery does not reverse a successful Commitment, withdrawal, assignment, closure, cancellation, or other accepted business transaction.
- Cancellation notifies affected volunteers; routine automatic closure requires no notification. Closed and canceled Tasks cease coverage notifications and recruitment.

---

# Business Artifacts

| Concept | Responsibility and relationships |
| --- | --- |
| Task Type | An approved organizational type of work from which Tasks are created. |
| Task Schedule | Recurrence for a Task Type's work when required; independent of volunteer responsibility. |
| Task Occurrence / Task | One instance of work, ad hoc or associated with a schedule, with its applicable coverage requirements. |
| Volunteer Commitment | A volunteer's responsibility for one occurrence; active Commitments determine coverage. |
| Recurring Volunteer Commitment | Normal recurring volunteer responsibility; remains distinct from the schedule and occurrence-specific responsibility. |
| Eligible Audience | Administratively controlled business eligibility for participation and relevant coverage communications; distinct from channel preferences. |
| Task Coordinator | The operational actor responsible for coordination and exceptions, not a substitute for the assigned volunteer's identity. |
| Task Discussion | Task-associated discussion content that does not itself change responsibility or Task state. |

Under ADR-006, Task Coordination business information and Task-specific eligibility and coverage policies may be platform-owned. Business authority is independent of physical storage. Using volunteer identity does not establish ownership of a platform-wide volunteer identity directory.

SMS context, pending confirmations, delivery state, audit evidence, and integration correlation identifiers are supporting technical state, distinct from these business artifacts.

---

# Business Services

Volunteer Task Coordination is a reusable Business Capability realized through Business Services. Those services govern Task creation, eligibility, coverage, responsibility, recurrence changes, coordinator authority, and Task Discussion boundaries.

Business rules and state transitions remain deterministic and authoritative across all User Experiences. Business Services determine which business events require communication and the meaning of volunteer actions. This document does not prescribe service decomposition, contracts, or APIs.

---

# Platform Services

Planned supporting services are:

- Notification Service: reusable communication orchestration and independently observable delivery outcomes.
- Audit Service: reusable support for accurately attributed, auditable responsibility-changing actions and operational history.

Business Services retain Task-specific policies. Platform Services provide shared support as required; they are not mandatory routing hops and do not decide eligibility, coverage, or responsibility.

---

# Integration Services

Provider-specific SMS and email communication belongs behind Integration Services. These integrations are not implemented for this capability; no provider is selected here.

Pawlytics is not required. It remains authoritative for official animal records, and External Systems remain outside the Volunteer Platform boundary. Holiday fostering and animal custody may intersect with future Foster Management; that capability and its custody behavior are outside this scope.

---

# User Experiences

Expected experiences are two-way SMS, mobile-first web, and coordinator interfaces over the same Business Services. They collect actions and confirmations and present outcomes without implementing independent business rules.

AI is not required for the initial capability. Deterministic inbound SMS may invoke Business Services without AI Orchestration. The established six-layer architecture remains unchanged.

---

# Validation

Before accepting a business action, validate:

- Identity, authority, and unambiguous Task context.
- Approved Task Type and permitted creation behavior where applicable.
- Current Task state and whether it permits the requested action; closed and canceled Tasks reject new Commitments and cease recruitment.
- Volunteer eligibility and applicable participation constraints, distinguishing authorized coordinator overrides.
- Explicit confirmation for volunteer responsibility-changing self-service.
- Available capacity when accepting a Commitment, atomic resolution of competing requests, and duplicate-request protection.
- Coordinator authority for manual closure or cancellation, or an appropriate occurrence boundary for automatic closure without inventing a Task end.
- Whether a recurring change affects a schedule, one occurrence, a substitution, or future volunteer responsibility.

After a responsibility change, derive coverage from active Commitments and identify any loss of required coverage independently of communication success. Only open Tasks recruit for coverage. Closure and cancellation preserve historical Commitments rather than treating them as new opportunities.

---

# Error Conditions

Business-level error conditions include unauthorized action, unapproved Task Type, ineligible participation, missing confirmation, unavailable or ambiguous Task context, a Task whose current state disallows the action, and capacity no longer available at acceptance.

An unsuccessful or unsupported request must not be represented as an accepted Commitment. Repeated requests must not create duplicate responsibility. Invalid discussion text must not be interpreted as a responsibility-changing action.

Notification failures are separate communication exceptions, not failures of an already accepted business transaction. They remain observable for operational follow-up.

---

# Human Review Requirements

Volunteer responsibility-changing self-service actions, including commitment and withdrawal, require explicit confirmation. Authorized coordinator assignments, reassignments, and removals do not require additional volunteer confirmation, but must be accurately attributed and auditable.

Routine notifications of authorized outcomes require no separate manual approval. No proof-of-work approval or completion-verification step is required.

Existing Observation and external official-record controls remain unchanged: Capture Field Observation, Review Observation Report, and Publish Observation Report retain reporter confirmation before publication; publication creates neither Intake nor an official Pawlytics animal record. Later organizational review determines whether an Observation proceeds toward Intake. This capability does not design that future process.

---

# Security Considerations

- Limit Task creation, participation, administration, and coordinator actions to authorized users under applicable business policy.
- Preserve identity, security, auditability, and historical integrity across all experiences and coordinator overrides.
- Distinguish the actor performing an assignment from the volunteer assigned responsibility.
- Protect Task, Commitment, discussion, and supporting technical information according to its authorized use.
- Do not treat SMS delivery, a discussion message, or a communication preference as authority to change responsibility.

Authentication mechanisms and technical access controls remain Solution Design concerns.

---

# Observability

The organization should be able to determine:

- Current Task information, active Commitments, and coverage relative to minimum and target.
- Which occurrences need coverage, including losses caused by withdrawal or reassignment.
- Normal recurring responsibility and occurrence-specific substitutions or adjustments.
- Who initiated responsibility changes, when they occurred, and whether they were volunteer self-service or coordinator actions.
- Task cancellation and operational closure history without implying verification of completed work.
- Whether minimum coverage was satisfied at the relevant occurrence end, where defined and applicable, independently of current closure or cancellation state and preserved volunteer responsibility history. No occurrence end or coverage outcome is invented for Tasks without a defined end.
- Communication outcomes and failures independently of accepted business outcomes.

---

# Open Requirements and Deferred Decisions

Business requirements still requiring confirmation are:

- Task Type-specific minimum coverage, target participation, and any maximum capacity or other participation constraints.
- Detailed eligibility and Task-creation permissions for each approved Task Type and the organizational authority administering them.

These gaps do not change the accepted boundaries. They must be resolved before dependent lifecycle or implementation details are finalized. No unconfirmed staffing quantities or arbitrary occurrence end boundaries are assumed.

Solution Design will determine database schemas, persistence products, service and API contracts, authentication mechanisms, recurrence algorithms and materialization horizons, SMS interaction TTL, Task-code formats, message templates, provider selection, hosting, and technical concurrency and delivery-failure mechanisms.

---

# Future Enhancements

Future AI experiences may interpret intent and propose actions while deterministic Business Services retain authority and responsibility-changing proposals require explicit human confirmation. AI is not an initial dependency or an implementation commitment.

Laundry may use shared Channels and Requests later, as described in [ADR-010](../adr/010-shared-channels-and-requests.md). This would not change the Task, coverage, or commitment rules in this specification.

---

# Related ADRs

- [ADR-001 — Platform-First Architecture](../adr/001-platform-first.md)
- [ADR-002 — Reusable Business Services](../adr/002-reusable-business-services.md)
- [ADR-004 — Observation-First Business Model](../adr/004-observation-first-business-model.md)
- [ADR-006 — Platform-Owned Business Information](../adr/006-platform-owned-business-information.md)

This specification follows [Architecture](../architecture.md) and the [Business Capability documentation guide](README.md).

---

# Related Diagrams

The following draft diagrams support this authoritative specification:

- [Capability Map](../../diagrams/volunteer-task-coordination/02-task-coordination-capability-map.md)
- [Business Workflow](../../diagrams/volunteer-task-coordination/03-task-coordination-workflow.md)
- [Task Lifecycle](../../diagrams/volunteer-task-coordination/04-task-lifecycle.md)
- [Commitment Lifecycle](../../diagrams/volunteer-task-coordination/05-commitment-lifecycle.md)
- [Confirmation and Communication Sequence](../../diagrams/volunteer-task-coordination/06-confirmation-communication-sequence.md)

Diagrams must follow [Diagram Standards](../diagram-standards.md). README.md remains the sole authoritative C4 System Context location; no parallel System Context is needed.
