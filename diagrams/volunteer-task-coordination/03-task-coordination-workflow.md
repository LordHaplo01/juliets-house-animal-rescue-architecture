# 03 - Volunteer Task Coordination Business Workflow

## Status

Draft — approved business rules; not implemented.

## Purpose

Show how operational events affect responsibility, coverage, recruitment, and the end of coordination, independently of communication delivery.

## Audience

- Volunteers and Task Coordinators
- Business Analysts
- Architects and Developers

## Diagram

```mermaid
flowchart TB
    Create["Authorized Task creation or scheduled occurrence"] --> Evaluate
    Event["Subsequent operational event"] --> Action{"Requested action?"}
    Action -->|Volunteer participation| Review["Volunteer reviews current Task and selects action"]
    Review --> Confirm{"Explicit commitment or withdrawal confirmation?"}
    Confirm -->|No or ambiguous| NoChange["No responsibility change"]
    Confirm -->|Yes| Validate["Business Service validates identity, authority, current Task state and applicable eligibility or capacity"]
    Action -->|Coordinator intervention| Coordinator["Authorized assignment, reassignment, removal, Task or schedule adjustment"]
    Coordinator --> Validate
    Validate --> Accepted{"Authoritative acceptance?"}
    Accepted -->|No| Reject["Present rejection or existing outcome; no duplicate Commitment"]
    Accepted -->|Yes| Change["Accept Commitment, withdrawal or coordinator change atomically; preserve attribution and history"]
    Change --> Evaluate{"Task open?"}
    Evaluate -->|Yes| Coverage{"Active Commitments meet minimum?"}
    Coverage -->|Yes| Covered["Required coverage satisfied; no urgent coverage broadcast"]
    Coverage -->|No| Need["Needs coverage; coordinator visibility"]
    Need --> Notify["Initiate appropriate coverage notification"]
    Notify -.-> Delivery["Communication delivery or independently observable failure"]
    Delivery -.->|If received| Review
    Direct["Volunteer views Task directly"] --> Review
    Evaluate -->|No| Ended["No recruitment or new Commitments; retain history"]
    Action -->|Manual closure or cancellation| Authority{"Authorized Task Coordinator?"}
    Authority -->|No| NoChange
    Authority -->|Close| Close["Close Task; cease recruitment; retain history"]
    Authority -->|Cancel| Cancel["Cancel Task; cease recruitment; retain history"]
    Action -->|Occurrence has passed| Boundary{"Appropriate occurrence boundary permits automatic closure?"}
    Boundary -->|Yes| Close
    Boundary -->|No defined end or not yet eligible| NoExpiry["No arbitrary expiration"]
    Close --> Ended
    Cancel --> Ended
    Cancel -.-> CancelNotice["Notify affected volunteers"]
    CancelNotice -.-> CancelOutcome["Cancellation delivered or independently observable failure; Task remains canceled"]
```

## Notes

- Solid arrows represent business flow. Dashed arrows represent communication, which may fail without reversing accepted business outcomes. Receiving a notice is not an accepted Commitment; every action still requires authoritative validation.
- The event entry represents later user or occurrence events, not polling, automatic escalation, or repeated reminders. Discussion posts never enter the Commitment acceptance path.
- A confirmed volunteer withdrawal recalculates coverage. If an open Task falls below minimum, appropriate recruitment starts; sufficient coverage avoids an urgent broadcast.
- Coordinator actions are accurately attributed and do not require additional volunteer confirmation for assignment, reassignment, or removal. Overrides cannot bypass identity, security, auditability, or historical integrity.
- Competing requests for the final position are resolved atomically; the first accepted Commitment wins. Pending confirmation reserves nothing.
- Automatic closure uses the appropriate occurrence end boundary when defined. An ad hoc Task without a defined end receives no arbitrary expiration. Routine automatic closure requires no notification.
- Both closure and cancellation stop coverage notifications and new Commitments, regardless of past coverage. Neither proves work was performed. Delivery of an earlier notice cannot reopen recruitment.

## References

- [Volunteer Task Coordination](../../docs/capabilities/volunteer-task-coordination.md)
- [Task Lifecycle](04-task-lifecycle.md)
- [Commitment Lifecycle](05-commitment-lifecycle.md)
- [ADR-002 — Reusable Business Services](../../docs/adr/002-reusable-business-services.md)
- [ADR-006 — Platform-Owned Business Information](../../docs/adr/006-platform-owned-business-information.md)
