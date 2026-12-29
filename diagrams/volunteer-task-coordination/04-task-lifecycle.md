# 04 - Task Lifecycle

## Status

Draft — approved business rules; not implemented.

## Purpose

Distinguish open Task coverage conditions from closure and cancellation, without treating coverage or closure as verified performance.

## Audience

- Task Coordinators
- Business Analysts
- Architects and Developers

## Diagram

```mermaid
stateDiagram-v2
    state Open {
        state InitialCoverage <<choice>>
        state "Needs coverage" as NeedsCoverage
        state "Covered" as Covered
        [*] --> InitialCoverage
        InitialCoverage --> NeedsCoverage: Active Commitments below minimum
        InitialCoverage --> Covered: Active Commitments meet minimum
        NeedsCoverage --> Covered: Accepted responsibility reaches minimum
        Covered --> NeedsCoverage: Withdrawal or removal loses minimum coverage
        NeedsCoverage --> NeedsCoverage: Change leaves coverage below minimum
        Covered --> Covered: Change leaves minimum coverage satisfied
    }
    [*] --> Open: Task created
    Open --> Closed: Authorized coordinator manually closes
    Open --> Closed: Occurrence passed and appropriate end boundary permits closure
    Open --> Canceled: Authorized coordinator cancels
```

## Notes

- Open contains coverage conditions derived from active Volunteer Commitments relative to minimum required coverage. Covered may still be below target participation; it does not mean full capacity or completed work.
- Both open coverage conditions may transition to Closed or Canceled. Neither state accepts new Commitments or initiates coverage notifications or recruitment. Historical shortfalls do not reopen a Task.
- Automatic closure uses an appropriate occurrence end boundary when defined. Not every Task has a fixed duration or scheduled end. Ad hoc Tasks without an end have no arbitrary expiration transition; an open uncovered Task does not expire because of its age.
- Cancellation notifies affected volunteers. Routine automatic closure requires no notification. Notification failures never reverse closure or cancellation.
- Closure and cancellation preserve the Task, historical responsibility, commitment source, changes, coordinator actions, timestamps, and audit evidence. They do not verify that work was performed.
- Current Task state, coverage against the applicable minimum at occurrence end, historical volunteer responsibility, and actual work completion are distinct. Historical coverage outcomes remain observable after closure or cancellation where applicable: an uncovered occurrence does not become successfully covered by entering Closed. No arbitrary end boundary or coverage outcome is inferred for a Task without a defined occurrence end; actual work completion is not verified.
- This diagram does not prescribe reopening, completion reporting, automatic escalation, repeated reminders, or a technical state schema. Operational exceptions remain with the coordinator.

## References

- [Volunteer Task Coordination — Task Lifecycle](../../docs/capabilities/volunteer-task-coordination.md#task-lifecycle)
- [Commitment Lifecycle](05-commitment-lifecycle.md)
- [ADR-006 — Platform-Owned Business Information](../../docs/adr/006-platform-owned-business-information.md)
