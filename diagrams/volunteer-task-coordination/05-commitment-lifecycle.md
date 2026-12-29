# 05 - Volunteer Commitment Lifecycle

## Status

Draft — approved business rules; not implemented.

## Purpose

Show occurrence-specific responsibility creation, withdrawal, and coordinator removal separately from Task state and SMS interaction state.

## Audience

- Volunteers and Task Coordinators
- Business Analysts
- Architects and Developers

## Diagram

```mermaid
stateDiagram-v2
    state "Active Commitment" as Active
    state "Withdrawn by volunteer" as Withdrawn
    state "Removed by coordinator" as Removed
    [*] --> Active: Confirmed volunteer action accepted atomically
    [*] --> Active: Authorized coordinator assignment accepted
    Active --> Withdrawn: Explicitly confirmed withdrawal accepted
    Active --> Removed: Authorized coordinator removal or reassignment accepted
```

## Notes

- Each view concerns one volunteer's responsibility for one Task Occurrence, not the recurring assignment or the Task's lifecycle. State names describe business meaning, not persistence fields.
- New Commitments require an open Task and authoritative validation of eligibility and capacity, subject to authorized ordinary-constraint overrides. Closed and canceled Tasks reject new Commitments even through coordinator assignment.
- Coordinator assignment is attributed to the coordinator rather than presented as volunteer self-commitment. Reassignment removes the prior responsibility and assigns the new volunteer with preserved attribution and history; this diagram does not prescribe an implementation sequence.
- Pending SMS confirmation is not a Commitment and reserves no capacity. Rejection and duplicate requests create no additional Commitment.
- Withdrawal or removal changes coverage for an open Task. Recruitment occurs only if required coverage is lost; closed or canceled Tasks never become new recruitment opportunities.
- Parent Task closure or cancellation preserves the historical Commitment and its source, changes, coordinator actions, timestamps, and audit evidence. It does not invent a volunteer withdrawal or erase responsibility. No extra Commitment transition is asserted solely to represent the parent Task closing.
- A temporary substitution changes occurrence-specific responsibility only. Task Schedule and Recurring Volunteer Commitment remain separate; future recurring assignments are not rewritten by substitution.

## References

- [Volunteer Task Coordination](../../docs/capabilities/volunteer-task-coordination.md)
- [Task Lifecycle](04-task-lifecycle.md)
- [ADR-002 — Reusable Business Services](../../docs/adr/002-reusable-business-services.md)
- [ADR-006 — Platform-Owned Business Information](../../docs/adr/006-platform-owned-business-information.md)
