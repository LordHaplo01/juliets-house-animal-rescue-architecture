# 02 - Volunteer Task Coordination Capability Map

## Status

Draft — documents accepted architecture; not implemented.

## Purpose

Show the capability's functional responsibilities and supporting architectural boundaries without prescribing service decomposition or process order.

## Audience

- Business Analysts
- Task Coordinators
- Architects and Developers

## Diagram

```mermaid
flowchart TB
    Capability["Volunteer Task Coordination Business Capability"]
    subgraph Experiences["User Experiences"]
        SMS["Deterministic two-way SMS"]
        Web["Mobile-first web"]
        Coordinator["Task Coordinator interface"]
    end
    Business["Task Coordination Business Services"]
    Responsibilities["Business responsibilities: approved Task creation and eligibility; coverage and Commitments; recurring work and substitutions; closure and cancellation; Task Discussion"]
    subgraph Support["Supporting Platform Services - planned"]
        Notification["Notification Service"]
        Audit["Audit Service"]
    end
    Integration["SMS and email Integration Services"]
    External["External communication systems"]
    Capability -->|Realized through| Business
    SMS -->|Invokes| Business
    Web -->|Invokes| Business
    Coordinator -->|Invokes| Business
    Business -->|Owns| Responsibilities
    Business -->|Communication intent| Notification
    Business -->|Attributable actions and history| Audit
    Notification -->|Provider communication| Integration
    Integration -->|Communicates with| External
    External -.->|Inbound communication| Integration
    Integration -.->|Inbound SMS to experience| SMS
```

## Notes

- The responsibility box is a functional summary, not a set of separate services or workflows. The map is not a C4 System Context or deployment diagram.
- Business Services own deterministic business rules and state transitions. Supporting services are used as required, not as mandatory routing hops.
- Notification supports communication orchestration; Task Coordination decides coverage policy and business events. Audit supports attribution and history. Provider behavior remains behind Integration Services, including inbound SMS.
- AI Orchestration is optional and unnecessary for this capability. External systems remain outside the platform; no Pawlytics dependency is introduced.
- Task Schedule and Recurring Volunteer Commitment are separate business concepts. Task Discussion remains Task-associated asynchronous content, not general-purpose messaging.

## References

- [Volunteer Task Coordination](../../docs/capabilities/volunteer-task-coordination.md)
- [Architecture](../../docs/architecture.md)
- [ADR-002 — Reusable Business Services](../../docs/adr/002-reusable-business-services.md)
- [ADR-006 — Platform-Owned Business Information](../../docs/adr/006-platform-owned-business-information.md)
