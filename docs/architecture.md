# Architecture

## Purpose

Describe the architectural structure, guiding concepts, and major responsibilities of the Juliet's House Volunteer Platform.

---

## Audience

- Enterprise Architects
- Solution Architects
- Developers
- Technical Leadership
- Future Contributors

---

# Overview

The Juliet's House Volunteer Platform follows a layered architecture that separates user experiences, conversational AI, business services, platform services, integration services, and external systems.

Each architectural layer has clearly defined responsibilities and communicates through well-defined interfaces. This separation enables business capabilities to remain reusable, maintainable, and independent of any single user interface or third-party platform.

The Observation capability reflects the principle that rescue work occurs before administrative work. Observation information is captured wherever rescue activities occur, confirmed by the reporter, and published as organizational working information through reusable Business Services. A later human organizational review determines whether it should proceed toward Intake. Other Business Capabilities may define and own independent business artifacts and lifecycles.

---

# Architectural Principles

The platform follows several core architectural principles:

- AI augments people; it does not replace human judgment.
- Human approval is required before official organizational records are created or modified.
- Business capabilities are implemented as reusable Business Services.
- Reusable technical capabilities are implemented as Platform Services.
- Business logic is independent of user interfaces.
- Integrations are isolated behind reusable services.
- The Volunteer Platform may be the authoritative owner of business information created and managed by its own Business Capabilities. External Systems remain authoritative for records explicitly assigned to those systems. Physical storage location does not determine business authority.
- Documentation evolves alongside implementation.
- The platform remains portable and deployment-agnostic whenever practical.
- Prefer simplicity over unnecessary complexity.

---

# Observation Business Artifact

The primary business artifact of the Observation capability is the **Observation Report**, as clarified in [ADR-004](adr/004-observation-first-business-model.md).

An Observation Report represents organizational working information captured during rescue activities. It may later inform an official organizational record through a separate Intake process.

An Observation Report may contain:

- Reporter
- Timestamp
- Location
- Voice transcript
- Documents (photographs, videos, and future supporting files)
- Observation summary
- One or more Animal Observations

An Observation Report may ultimately inform one or many official animal records through a separate Intake process.

This separation allows field observations to be captured naturally while administrative processes occur later.

---

# Observation Information Lifecycle

Observation information follows this lifecycle. It is not a universal lifecycle for all platform business information. Capture Field Observation, Review Observation Report, and Publish Observation Report comprise the implemented Observation interaction.

```text
Capture
    ↓
Validate
    ↓
Review
    ↓
Confirm
    ↓
Publish
```

### Capture

Information is collected through conversational experiences such as voice, text, and supporting documents.

### Validate

Business Services validate captured information, normalize data, and prepare it for review.

### Review

The proposed Observation Report is presented to the reporter for verification.

### Confirm

The reporter confirms the information before publication as organizational working information.

### Publish

Confirmed information is published as an Observation Report that remains organizational working information and is available for downstream organizational review.

Observation publication does not create an Intake or an official animal record. The publishing destination may evolve over time without affecting the user experience or Business Services.

---

# Business Information Ownership and Authorization

[ADR-006](adr/006-platform-owned-business-information.md) establishes platform authority over business information created and managed by its own Business Capabilities, independently of physical persistence. Business Services govern business rules and state transitions; Platform Services provide reusable support.

For Volunteer Task Coordination, business information may include Task Types, Task Schedules, Tasks, Volunteer Commitments, Recurring Volunteer Commitments, Task Discussions, and Task-specific eligibility and coverage policies. Task Coordination does not own a platform-wide volunteer identity directory; [ADR-008](adr/008-platform-people-and-roles.md) separately establishes one platform-wide list of people and roles. Task Discussion remains associated with this capability and does not establish general-purpose messaging.

Supporting technical state may also be platform-managed, including SMS interaction context, pending confirmations, communication delivery state, audit evidence, and integration correlation identifiers. It is distinct from business state: pending confirmation does not reserve capacity, and failed notification delivery does not roll back a successful business transaction.

Volunteer responsibility-changing self-service actions require explicit confirmation. Authorized Task Coordinators may assign, reassign, and remove volunteers without additional volunteer confirmation. Coordinator actions must be accurately attributed and auditable; coordinator authority does not override identity, security, auditability, or historical integrity.

Routine notification of an already authorized business outcome does not require separate manual approval. External official-record modification continues to require applicable human review and authorization. Existing Observation review and publication requirements remain unchanged.

Authentication and business authorization are separate responsibilities. An authentication integration authenticates a person; the platform resolves that identity, and Business Services enforce volunteer eligibility and coordinator permissions. The current Laundry proof of concept expects a proxy-supplied Authentik identity header and delegates role and eligibility decisions to the Business Service. Ingress must replace caller-supplied identity headers with trusted values before requests reach the workflow. Traefik and Authentik are current PoC deployment choices, not permanent platform dependencies; the authentication integration must remain replaceable, and no future identity product or migration has been selected. n8n is a workflow implementation component, not the identity authority, and volunteers do not require n8n accounts. Privileged n8n editor access remains separate from volunteer access.

The Laundry implementation assembles a mobile-friendly page in an n8n workflow, sends same-origin API requests through the shared Volunteer Platform entry point, and delegates transactional state and authorization to PostgreSQL Business Service logic. Laundry is a proof of concept and is not approved for production use. Validation records are maintained privately. The Docker Compose repository is the only authorized deployment mechanism; commits to this architecture repository do not deploy routing, containers, or workflow changes.

---

# Shared Concepts and Organization Boundaries

The following decisions are accepted. Animal identity and the people and roles list have a first implementation, deployed with Foster Care. Intake is built but not released:

- **Animal identity:** the platform gives each animal its own identifier. A Pawlytics identifier is optional, and Pawlytics remains authoritative for official animal records. See [ADR-007](adr/007-platform-animal-identity.md).
- **People and roles:** there is one platform-wide list of people, who can hold several roles or none. Each capability defines what those roles may do. Authentication remains separate and replaceable. Laundry's separate list moves to the platform-wide list at a later date. See [ADR-008](adr/008-platform-people-and-roles.md).
- **Intake:** an intake in Foster Care saves a report and creates platform animal records. Both are working information. Official records still need a later human process. See [ADR-012](adr/012-intake-in-the-platform.md).
- **Organizations:** each organization has its own deployment and data. Its rules, choices, contacts, checklists, messages, units, and branding are settings. See [ADR-009](adr/009-separate-deployment-per-organization.md).
- **Channels and Requests:** any capability can use a shared way to raise a Request, involve people, and keep the conversation. A Request is not a Task and never replaces a phone call for urgent concerns. See [ADR-010](adr/010-shared-channels-and-requests.md).
- **Record and delivery:** the platform holds the record. Email and messaging apps deliver it and can be replaced. See [ADR-011](adr/011-platform-record-and-replaceable-delivery.md).

---

# Layered Architecture

## Layer 1 — Experience Layer

Provides user-facing experiences that interact with the platform.

### Responsibilities

- Capture observations
- Present organizational knowledge
- Display summaries
- Collect confirmations and approvals
- Initiate business capabilities

### Examples

- AI Assistant
- Future Volunteer Portal
- Future Administrative Portal
- Future Mobile Applications
- Future Messaging Integrations

Accepted Volunteer Task Coordination experiences include SMS, mobile-first web, and coordinator interfaces. They present and act on the same authoritative business state through Business Services; they do not own business rules.

Accepted Foster Care experiences are a mobile-friendly web experience, email, and a messaging bot. The web experience is the main one and can be installed on a phone's home screen.

---

## Layer 2 — AI Orchestration Layer

Responsible for understanding user intent and orchestrating platform capabilities.

This layer is used by AI-enabled experiences and is not required for User Experiences that do not use AI.

Foster Care does not require AI. In its accepted intake, an optional assistant returns a draft that the application checks and a person saves.

Volunteer Task Coordination does not require AI. Deterministic inbound SMS interactions may invoke Business Services without AI Orchestration.

### Responsibilities

- Determine user intent
- Conduct conversations
- Extract structured information
- Summarize observations
- Invoke business workflows

### The AI does not

- Implement business rules
- Validate organizational policies
- Authenticate with external systems
- Persist organizational data

---

## Layer 3 — Business Services Layer

Implements reusable organizational capabilities.

Business Services are independent of the user interface and may be consumed by conversational AI, future web applications, scheduled automations, or additional integrations.

### Implemented and Tested Business Capabilities

- Capture Field Observation
- Review Observation Report
- Publish Observation Report

### Implemented Business Capabilities

- Knowledge Search

### Not Implemented

- Update Animal

### Architecturally Accepted / Partially Implemented

- Volunteer Task Coordination — a reusable Business Capability realized through Business Services. A Laundry-specific proof of concept exists. The full reusable capability is not implemented, and its solution design is incomplete.
- [Foster Care](capabilities/foster-care.md) — the first slice of Foster Management. The [Solution Design](solution-design/foster-care.md) is approved for step 1. Pieces 1a, 2, 1b, 3, 4a, and 4c are released and running on the server as of 2027-01-01 for one foster: sign-in, animals, photos, updates, health issues, and a redesign. Intake is built but not released.

### Architecturally Accepted / Not Implemented

- Channels and Requests — shared by other Business Capabilities.

### Future Business Capabilities

- Create Official Intake
- Foster Management beyond Foster Care
- Adoption Assistance
- Volunteer Management
- Reporting

### Responsibilities

- Business validation
- Data normalization
- Business rules
- Workflow orchestration
- Human approval
- Business policy enforcement

---

## Layer 4 — Platform Services Layer

Provides reusable technical capabilities shared across Business Services.

Platform Services encapsulate technical functionality that is not specific to a single business capability and promote reuse across the platform.

### Established Platform Services

- Configuration Service
- ID Generation Service
- Document Service — An initial implementation supports Observation documents. Use by other capabilities is not yet implemented.

### Planned Platform Services

- Notification Service
- Audit Service

Notification Service supports reusable communication orchestration; Audit Service supports auditable actions. Task Coordination Business Services retain Task-specific eligibility, coverage, and authorization rules. These supporting services are used as required, not as mandatory routing dependencies.

### Responsibilities

- Shared technical capabilities
- Document management
- Identifier generation
- Configuration management
- Cross-cutting platform functionality

---

## Layer 5 — Integration Services Layer

Provides reusable interfaces to external systems.

### Responsibilities

- Authentication
- API execution
- GraphQL execution
- Retry logic
- Response parsing
- Error handling
- Logging

Business Services communicate with external systems only through this layer.

Provider-specific SMS and email communication for Task Coordination belongs in Integration Services. The same applies to email and messaging for Requests and Foster Care, including incoming replies.

---

## Layer 6 — External Systems Layer

External Systems remain authoritative for records explicitly assigned to them. Pawlytics remains authoritative for official animal records. Platform-owned business information does not change that authority, and physical storage location does not determine business authority.

External Systems are represented as the sixth architectural layer but remain outside the Volunteer Platform boundary.

### Examples

- Pawlytics
- Google Workspace
- Mailchimp
- Future organizational systems

The Volunteer Platform augments these systems but does not replace them.

---

# Architectural Data Flow

A simplified view of permitted dependencies within the platform is shown below.

```text
Experience Layer
    ├── AI Orchestration Layer, when the experience is AI-enabled
    │       └── Business Services Layer
    └── Business Services Layer, when AI orchestration is not required

Business Services Layer
    ├── Platform Services Layer, as required
    └── Integration Services Layer, as required

Integration Services Layer
    └── External Systems Layer
```

User Experiences may invoke Business Services directly or use AI Orchestration when appropriate. Business Services may orchestrate Platform Services and invoke Integration Services as required. Integration Services encapsulate communication with External Systems.

---

# Architectural Style

The Juliet's House Volunteer Platform follows a layered architecture composed of reusable Business Services supported by reusable Platform Services.

The architecture intentionally separates:

- User experiences
- Conversational orchestration
- Business capabilities
- Platform capabilities
- Integration services
- External systems

Business Services implement organizational capabilities such as capturing and publishing observations, with additional capabilities such as animal record updates introduced when implemented.

Platform Services provide reusable technical capabilities that support multiple Business Services. Examples include document management, configuration, identifier generation, notifications, and other shared infrastructure concerns.

This separation allows the platform to evolve by adding new user interfaces, business workflows, platform capabilities, or integrations without requiring significant architectural redesign.

Conversational AI is one experience into the platform rather than the platform itself.

Business capabilities remain reusable regardless of whether they are invoked by conversational interfaces, web applications, scheduled automations, or future integrations.
