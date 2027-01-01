# Roadmap

## Purpose

This roadmap describes the planned evolution of the Juliet's House Volunteer Platform.

Roadmap phases represent the progressive maturity of business capabilities rather than fixed delivery dates. Priorities may change as additional stakeholder feedback and organizational requirements are discovered.

---

## Audience

- Leadership
- Project Stakeholders
- Architects
- Developers

---

# Phase 1 — Foundation

Establish the core platform capabilities required to support mobile rescue operations and future platform expansion.

### Implemented Business Capabilities

- Capture Field Observation
- Review Observation Report
- Publish Observation Report
- Knowledge Search

### Not Implemented Business Capabilities

- Human Approval Workflow — downstream responsibility not implemented
- Update Animal

### Platform Services

- Document Service — An initial implementation supports Observation documents. Use by other capabilities is not yet implemented.

### Integration Services

- Excel Publication — implemented
- Pawlytics Integration — not implemented

### Architecture / Governance

- Architecture Documentation

---

# Phase 2 — Operational Workflows

Expand support for day-to-day rescue operations beyond field observations.

### Business Capabilities / Business Services

- Official Animal Intake
- Foster Management
- Adoption Assistance
- Volunteer Coordination
- Organizational Notifications

Within Volunteer Coordination, the reusable Volunteer Task Coordination capability is architecturally accepted but not complete. A Laundry-specific proof of concept has implementation source and local tests in the canonical repository; it does not implement the broader capability. Its architecture reconciliation is recorded in [ADR-004](adr/004-observation-first-business-model.md) and [ADR-006](adr/006-platform-owned-business-information.md). The [capability specification](capabilities/volunteer-task-coordination.md) includes approved closure and cancellation rules and references supporting draft diagrams for review. Full solution design remains incomplete. This status does not change delivery priority.

[Foster Care](capabilities/foster-care.md) is the first slice of Foster Management. It is architecturally accepted, and the [Solution Design](solution-design/foster-care.md) is approved for step 1. Pieces 1a, 2, 1b, 3, 4a, and 4c are released and running on the server as of 2027-01-01 for one foster: sign-in, animals, photos, updates, health issues, and a redesign. Version 1 is built for one foster's own use, in this order:

1. Web experience and animal record, including a redesign, intake, care schedules, and whole-litter weighing
2. Health and Adoption Requests by email to default recipients, with the ability to add a person or a role to a Request
3. Email replies saved to the Request
4. Messaging bot for the foster

Intake in Foster Care is accepted in [ADR-012](adr/012-intake-in-the-platform.md). It is built but not released. It records found animals and creates platform animal records. It replaces the earlier spreadsheet, chat page, and form once it works. It is separate from Official Animal Intake above, which still needs its own human process.

Version 1 introduces the shared animal identity, people and roles, and Channels and Requests that later capabilities can use. Its web experience and messaging bot are limited to Foster Care; the broader portal and messaging integrations remain in Phase 4. The web experience can be installed on a phone's home screen, but it is not one of the Phase 4 Mobile Applications.

Organizational notification behavior may require a Business Service supported by a reusable Notification Service. Detailed requirements remain to be defined.

### Integration Services

- Mailchimp Integration

### Platform Evolution

- Additional Workflow Automation
- Enhanced Knowledge Management

---

# Phase 3 — Operational Excellence

Provide administrative visibility, reporting, and platform management capabilities.

### Business Capabilities / Business Services

- Reporting
- Analytics
- Administrative Workflows
- Knowledge Base Management

### User Experiences

- Administrative Portal
- Operational Dashboards

### Platform Services

- Platform Monitoring

---

# Phase 4 — Platform Expansion

Extend the platform to additional user experiences and organizational systems.

### User Experiences

- Volunteer Portal
- Mobile Applications
- Messaging Platform Integrations

### Integrations

- Additional Organizational Systems
- Future Third-Party Integrations

### Platform Evolution

- Additional AI Experiences
- Expanded Business Services
- Future Organizational Capabilities

---

# Roadmap Philosophy

The Volunteer Platform is intended to evolve incrementally through reusable business capabilities.

Each phase builds upon previously established architectural foundations while preserving:

- Human-centered workflows
- Reusable Business Services
- Reusable Platform Services
- Separation of concerns
- Integration independence
- Long-term maintainability

Roadmap priorities will continue to evolve as additional stakeholder knowledge and organizational requirements are discovered.
