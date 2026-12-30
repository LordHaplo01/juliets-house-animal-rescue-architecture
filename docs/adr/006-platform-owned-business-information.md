# ADR-006: Platform-Owned Business Information

## Status

Accepted

---

## Context

The platform architecture previously assigned ownership of all persistent organizational data to External Systems. That wording did not distinguish official records assigned to existing systems from information created and managed by the platform's own Business Capabilities.

At the time this decision was accepted, Volunteer Task Coordination had not been implemented. A Laundry-specific proof of concept now exists; current implementation status and scope are maintained in [`chatgpt/context.md`](../../chatgpt/context.md). The accepted capability requires independent operational business information, including Tasks and Volunteer Commitments, without an Observation workflow or Pawlytics dependency. Its acceptance exposed the need for an explicit ownership principle beyond the existing service-boundary decisions.

---

## Decision

The Volunteer Platform may be the authoritative owner of business information created and managed by its own Business Capabilities. External Systems remain authoritative for records explicitly assigned to those systems. Physical storage location does not determine business authority.

This decision replaces the blanket external ownership principle. It does not transfer authority over existing external records to the platform.

### Business Authority and Physical Persistence

Business authority determines which capability governs the meaning, rules, and state transitions of information. Physical persistence determines where and how that information is stored. Moving or externally hosting storage does not by itself transfer business authority.

For Volunteer Task Coordination, platform-owned business information may include:

- Task Types
- Task Schedules
- Task Occurrences / Tasks
- Volunteer Commitments
- Recurring Volunteer Commitments
- Task Discussions
- Task-specific eligibility and coverage policies

These artifacts are independent of Observation Reports. Task Discussion remains associated with Task Coordination and does not establish a general-purpose messaging capability. Use of volunteer identity and eligibility does not establish ownership of a platform-wide volunteer identity directory.

> **Note:** [ADR-008 — Platform-Wide People and Roles](008-platform-people-and-roles.md) later established one platform-wide list of people. This decision is otherwise unchanged.

### Supporting Technical State

The platform may also manage SMS interaction context, pending confirmations, communication delivery state, audit evidence, and integration correlation identifiers. These support business operations but are distinct from authoritative business state.

Pending confirmation does not establish a Commitment or reserve capacity. Communication delivery failure does not roll back an already successful business transaction. Audit evidence preserves attribution and history; it is distinct from current Task and Commitment state.

### Service Responsibilities and External Systems

- Business Services remain authoritative for business rules and state transitions.
- Platform Services provide reusable supporting capabilities. Notification and Audit remain planned Platform Services; Task-specific policy remains in Business Services.
- Integration Services encapsulate external-system communication, including provider-specific SMS and email behavior.
- External Systems remain outside the Volunteer Platform boundary. Pawlytics remains authoritative for official animal records.

The six-layer architecture is unchanged. Platform Services are used as required, not as mandatory routing dependencies. SMS, mobile web, and coordinator interfaces may consume the same Business Services. AI Orchestration is optional; deterministic inbound SMS does not require AI.

### Human Review and Authorization

Volunteer responsibility-changing self-service actions require explicit confirmation. Authorized Task Coordinators may assign, reassign, and remove volunteers without additional volunteer confirmation; their actions must be accurately attributed and auditable, not represented as volunteer self-commitments.

Routine notification of an already authorized business outcome requires no separate manual approval. External official-record modification continues to require applicable human review and authorization. Existing Observation review and publication requirements remain unchanged. Identity, security, auditability, and historical integrity are not overridden by coordinator authority.

---

## Consequences

### Benefits

- Business Capabilities can own independent information without forcing it into Observation Reports or an unrelated external system.
- Business authority remains consistent across User Experiences and storage changes.
- External systems of record retain their assigned authority.
- Business state and supporting technical state have explicit, separate responsibilities.

### Tradeoffs

- Platform-owned information brings responsibility for its integrity, access controls, history, and operational lifecycle.
- Documentation and future Solution Design must make ownership and external-system boundaries explicit.
- Business outcomes, communication delivery, and audit evidence must remain distinguishable and observable.

No database, storage engine, persistence framework, provider, or hosting model is selected. Architectural acceptance does not imply implementation.

---

## Relationship to Existing ADRs

- [ADR-001 — Platform-First Architecture](001-platform-first.md): preserves platform boundaries and optional AI Orchestration.
- [ADR-002 — Reusable Business Services](002-reusable-business-services.md): preserves business-rule authority and supporting service boundaries; this ADR adds explicit information ownership.
- [ADR-003 — Dedicated GraphQL Integration Layer](003-dedicated-graphQL-integration-layer.md): preserves external GraphQL integration boundaries; Task Coordination does not acquire a Pawlytics dependency.
- [ADR-004 — Observation-First Business Model](004-observation-first-business-model.md): retains Observation-specific semantics and external authority over official animal records.
- [ADR-005 — Reusable Document Service](005-reusable-document-service.md): preserves technical document management and storage abstraction; document persistence alone does not establish general business authority.

## Related Documents

- [Architecture](../architecture.md)
- [Volunteer Task Coordination backlog](../../backlog/001-volunteer-task-coordination.md)
