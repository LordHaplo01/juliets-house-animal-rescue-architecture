# ADR-0004

## Title

Observation-First Business Model

## Status

Accepted

---

## Context

Initial platform planning assumed that the primary business process was the creation of animal intake records.

As stakeholder discussions continued, it became clear that this assumption did not accurately reflect Juliet's House's operational workflow.

Rescue activities typically begin with the collection of information in the field. Administrative processing occurs later after staff have had an opportunity to review, verify, and approve the information.

A single rescue activity may involve multiple animals, additional observations, photographs, or follow-up information before official organizational records are created.

Modeling the platform around official animal intake records would tightly couple field activities to administrative processes and reduce the platform's flexibility as organizational workflows evolve.

---

## Decision

The platform adopts an Observation-First Business Model for the Observation capability and its relationship to future Intake processing.

The primary business artifact of the Observation capability is the **Observation Report**. Other Business Capabilities may define and own independent business artifacts.

An Observation Report represents organizational working information captured during rescue activities.

Each Observation Report may contain one or more Animal Observations.

Reporter-confirmed Observation Reports are published as organizational working information.

Capture Field Observation, Review Observation Report, and Publish Observation Report comprise the implemented Observation interaction. Reporter confirmation is required before publication. Publication creates neither an Intake nor an official Pawlytics animal record.

Official animal records are created or updated only through a later Intake process after human organizational review and approval.

This business model separates field information capture from administrative record management while allowing both processes to evolve independently.

---

## Consequences

### Benefits

- Accurately reflects Juliet's House operational workflow
- Supports one-to-many relationships between rescue activities and observed animals
- Decouples field observations from administrative processing
- Simplifies mobile data capture
- Supports incremental information gathering
- Preserves human review before organizational records are published
- Provides flexibility for future workflow evolution

### Tradeoffs

- Introduces an additional business artifact
- Requires a separate downstream process before official animal records are created or updated
- Requires lifecycle management for Observation Reports

---

## Notes

This architectural decision establishes the Observation Report as the primary business artifact within the Observation capability.

Future Business Services, workflows, integrations, and user experiences consuming published Observation Reports should treat them as organizational working information rather than assuming immediate creation or modification of official organizational records.

External systems, including Pawlytics, remain the authoritative owners of official animal records.

Published Observation Reports remain organizational working information until a later human organizational review determines whether they should proceed toward Intake.

---

## Scope Clarification — 2026-10-08

The approved Volunteer Task Coordination reconciliation clarified the earlier references to the Observation Report as primary "throughout the platform" and to future services operating on published Observation Reports. Those statements apply to Observation information and its relationship to Intake, not to every Business Capability. Independent operational artifacts such as Tasks and Volunteer Commitments do not originate from the Observation workflow.

This clarification preserves the original accepted Observation-first decision; it does not supersede this ADR or define the future Observation-to-Intake design. [ADR-006](006-platform-owned-business-information.md) separately establishes platform-owned business information and supporting technical state.

---

## Scope Clarification — 2027-01-01

[ADR-012](012-intake-in-the-platform.md) accepts intake inside the platform. Its Intake Report is the platform's stored form of an Observation Report, and saving one also creates platform animal records. Those are working information, not official records.

The reporter's review before saving still applies. Official animal records still require a later human process, as this ADR decided.
