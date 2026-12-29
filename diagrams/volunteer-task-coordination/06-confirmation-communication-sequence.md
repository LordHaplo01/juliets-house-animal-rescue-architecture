# 06 - Confirmation and Communication Sequence

## Status

Draft — accepted architectural interaction; not implemented.

## Purpose

Show deterministic SMS confirmation, authoritative Commitment acceptance, and communication outcomes that cannot undo a successful business transaction.

## Audience

- Architects and Developers
- Business Analysts
- Task Coordinators

## Diagram

```mermaid
sequenceDiagram
    participant V as Volunteer
    participant P as External communication system
    participant I as SMS and email Integration Services
    participant U as Deterministic SMS User Experience
    participant B as Task Coordination Business Service
    participant N as Notification Service
    participant A as Audit Service

    B->>N: Open Task needs coverage; notify Eligible Audience
    N->>I: Deliver available-work notification
    I->>P: Provider-specific communication
    alt Notification delivered
        P-->>V: Available work and Task context
    else Delivery fails
        P-->>I: Delivery failure
        I-->>N: Independently observable failure
        Note over B,N: Task and Commitment state unchanged; no automatic reminder loop
    end

    opt Volunteer responds to available Task
        V->>P: Select an action
        P->>I: Inbound SMS
        I->>U: Inbound interaction
        alt Unsupported or ambiguous action or Task context
            Note over U,B: Establish unambiguous context before proceeding; no business-state change
        else Unambiguous proposed commitment
            U->>N: Request explicit confirmation for identified Task and action
            N->>I: Deliver confirmation prompt
            I->>P: Provider-specific SMS
            P-->>V: Confirmation prompt if delivered
            Note over U,B: Pending confirmation is technical state; no capacity reservation
            opt Volunteer explicitly confirms
                V->>P: Confirm identified action
                P->>I: Inbound confirmation
                I->>U: Confirmed interaction context
                U->>B: Request Commitment with human confirmation
                B->>B: Validate identity, eligibility, current Task state and capacity; decide atomically
                alt New Commitment accepted
                    Note over B: First successfully accepted request wins the final position
                    B->>A: Record responsibility, source, actor and time
                    B->>B: Recalculate coverage
                    B-->>U: Authoritative accepted outcome
                else Request already accepted
                    B-->>U: Existing authoritative outcome; no duplicate Commitment
                else Rejected including competing request taking capacity
                    B-->>U: Authoritative rejection; no new Commitment
                end
                U->>N: Communicate authoritative outcome
                N->>I: SMS outcome; optional email receipt when available and appropriate
                I->>P: Provider-specific delivery
                alt Outcome communication delivered
                    P-->>V: Authoritative acceptance, existing outcome or rejection
                else Outcome delivery fails
                    P-->>I: Delivery failure
                    I-->>N: Independently observable failure
                    Note over B,N: Accepted business state remains authoritative; no rollback
                end
            end
        end
    end
```

## Notes

- This is an architectural responsibility sequence, not an API contract or a prescribed transport implementation. All provider communication stays behind Integration Services. External communication systems are outside the platform; none is selected.
- The SMS experience collects deterministic intent and confirmation; Business Services own validation and acceptance. No AI Orchestration is required. Mobile web and coordinator experiences use the same business authority, although this view follows volunteer SMS self-service.
- Notification Service performs reusable delivery orchestration. Showing experience confirmation prompts and presentation of outcomes does not move Task policy into that service or require every business operation to route through it.
- The displayed request must be revalidated at acceptance. Closed or canceled Tasks cannot accept new Commitments; a previously delivered invitation or confirmation prompt is not permission to bypass current state.
- Delivery of a prompt does not imply a Commitment. No response, ambiguous context, or a discussion message creates responsibility. Explicitly confirmed withdrawal uses the same authority and attribution principles without requiring available capacity for a new Commitment.
- Audit Service supports attributable responsibility changes. The diagram does not prescribe audit persistence, delivery retries, or failure-recovery mechanisms.
- SMS is preferred for immediate outcomes; email receipts are optional. Routine notification requires no separate manual approval. Mobile web can present the current authoritative state even if a communication fails.
- Closure and cancellation follow the same separation of business state from delivery: cancellation notifies affected volunteers; routine automatic closure requires no notification. Neither delivery failure nor old SMS context reopens recruitment. See the lifecycle and workflow views.

## References

- [Volunteer Task Coordination](../../docs/capabilities/volunteer-task-coordination.md)
- [Business Workflow](03-task-coordination-workflow.md)
- [Task Lifecycle](04-task-lifecycle.md)
- [ADR-002 — Reusable Business Services](../../docs/adr/002-reusable-business-services.md)
- [ADR-006 — Platform-Owned Business Information](../../docs/adr/006-platform-owned-business-information.md)
