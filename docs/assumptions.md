# Assumptions

## Purpose

This document captures assumptions made during the architecture and design of the Juliet's House Animal Rescue Volunteer Platform.

These assumptions represent the team's current understanding of the organization, business processes, and technical environment. They will be reviewed and updated as additional stakeholder knowledge is gathered and implementation progresses.

---

## Audience

- Enterprise Architects
- Solution Architects
- Developers
- Project Stakeholders

---

## Organization

- Juliet's House Animal Rescue intends to continue using Pawlytics as its primary system of record for animal management.
- Existing organizational processes should be augmented rather than replaced.
- Rescue activities frequently occur away from the shelter and administrative staff.
- Volunteers and staff have varying levels of technical proficiency.
- Staff availability for reviewing submitted information is limited.
- Organizational processes will continue to evolve as operational needs change.

---

## Business Process

- Information capture and official animal intake are separate business activities.
- A single field observation may describe one or many animals.
- Field observations should be captured as close to the rescue activity as possible.
- Administrative processing may occur after rescue activities have been completed.
- Human review will remain part of the organization's operational process before official organizational records are created or modified.
- Observation information may require editing or clarification before it is confirmed and published as organizational working information.

---

## Technology

- Pawlytics will remain the authoritative source for official animal records.
- Pawlytics provides a supported GraphQL API suitable for future integration.
- OAuth credentials will be available for production integration.
- Google Workspace is available for organizational collaboration.
- Until [Intake in the Platform](adr/012-intake-in-the-platform.md) works, Excel provides intermediate persistence and visualization for published Observation Reports. It is not the authoritative animal system of record and is expected to be removable without changing the business capability model.
- Mailchimp is used by the organization, but its current implementation and future integration requirements are not yet fully understood.
- The organizational knowledge base will continue to expand as additional documentation becomes available.
- Modern mobile devices used by volunteers will provide native support for voice input and photo capture.

---

## Platform

- AI should assist people rather than replace human judgment.
- External official-record modification continues to require applicable human review and authorization. Observation reporter confirmation before publication remains required; routine notification of an already authorized business outcome requires no separate manual approval.
- Business capabilities should remain independent of specific third-party vendors whenever practical.
- Components should remain portable between self-hosted and cloud environments.
- Business workflows should be reusable across multiple user experiences.
- Additional user experiences (such as web portals, mobile applications, or messaging platforms) may consume the same business capabilities in the future.

---

## Accepted Architectural Boundaries

These boundaries are approved decisions, not assumptions awaiting validation:

- [ADR-004](adr/004-observation-first-business-model.md) governs Observation information and its relationship to future Intake processing; other capabilities may own independent artifacts.
- [ADR-006](adr/006-platform-owned-business-information.md) permits platform-owned business information and supporting technical state. External Systems retain authority over explicitly assigned records; physical storage location does not determine business authority.
- Volunteer responsibility-changing self-service actions require explicit confirmation. Authorized Task Coordinators may assign, reassign, and remove volunteers without additional volunteer confirmation, with accurate attribution and auditability. Identity, security, auditability, and historical integrity remain protected.
- Task Coordination does not require Pawlytics or establish ownership of a platform-wide volunteer identity directory. Its persistence technologies remain undecided.
- [ADR-007](adr/007-platform-animal-identity.md) gives each animal a platform identifier. A Pawlytics identifier is optional.
- [ADR-008](adr/008-platform-people-and-roles.md) establishes one platform-wide list of people and roles. Each capability defines what those roles may do.
- [ADR-009](adr/009-separate-deployment-per-organization.md) gives each organization its own deployment, data, and settings.
- [ADR-010](adr/010-shared-channels-and-requests.md) makes Channels and Requests shared across the platform. Task coverage and commitment rules stay with Task Coordination.
- [ADR-011](adr/011-platform-record-and-replaceable-delivery.md) keeps the record in the platform. Email and messaging apps are replaceable ways to deliver it.
- [ADR-012](adr/012-intake-in-the-platform.md) makes intake part of Foster Care. An Intake Report is working information, and an assistant may draft it but never saves it.
- Authentication and business authorization are separate: the platform resolves authenticated identities, while Business Services enforce volunteer and coordinator permissions. Traefik and Authentik are replaceable choices for the current Laundry proof of concept, not permanent platform dependencies; volunteers do not require n8n accounts.

---

## Documentation

- Documentation evolves alongside implementation.
- Architecture documentation is considered the authoritative reference for platform design.
- Architectural decisions should be captured through Architecture Decision Records (ADRs).
- Business terminology should remain consistent across documentation, diagrams, and implementation.

---

## Future Validation

The following assumptions should be validated during future stakeholder discussions:

- Downstream organizational review and Intake approval responsibilities.
- Long-term process for reviewing published Observation Reports and converting approved information into official animal records.
- Photo retention and storage requirements.
- What adopter information fosters may keep.
- Foster care rules that affect reminders and guidance, including weigh-in frequency.
- Observation editing requirements after initial submission.
- Additional metadata required during field observations.
- Future mobile device capabilities and operating environment.
