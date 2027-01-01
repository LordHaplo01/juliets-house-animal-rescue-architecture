# Juliet's House Animal Rescue Volunteer Platform
*Canonical Architecture and Implementation Repository*

![Status](https://img.shields.io/badge/status-active-blue)
![Platform](https://img.shields.io/badge/platform-MVP-yellow)
![Architecture](https://img.shields.io/badge/C4-Architecture-green)
![Documentation](https://img.shields.io/badge/docs-living-orange)

This repository is the canonical source for the **Juliet's House Volunteer Platform**: its architecture, accepted business rules, implementation source, tests, and vendor-handoff documentation.

The repository follows an architecture-first approach. Documentation and implementation evolve together and provide the authoritative reference for future platform development and vendor handoff.

---

## Purpose

The Juliet's House Volunteer Platform is designed to support the organization's rescue operations by enabling volunteers and staff to capture, manage, and act upon organizational information through intuitive digital experiences.

This repository exists to:

- Define the platform vision
- Document the system architecture
- Capture Architecture Decision Records (ADRs)
- Describe business capabilities and workflows
- Model system interactions using C4 and supporting diagrams
- Guide future implementation
- Preserve the platform's implementation source and focused tests
- Explain how the platform is configured, operated, troubleshot, and extended
- Preserve architectural consistency as the platform evolves

The platform augments existing organizational processes while integrating with Juliet's House Animal Rescue's existing systems of record.

## Repository and Deployment Authority

This is the existing architecture repository and the canonical home for approved platform documentation and source code. The repository is mirrored publicly; committed files must not contain credentials, private identity data, or local configuration. A workspace folder is not, by itself, a Git repository or an approved repository boundary.

The existing Docker Compose repository is the **only authorized deployment mechanism**. Changes here do not deploy containers, update Traefik at runtime, or update an n8n workflow. Workflow source updates and workflow publication/activation are separate operations and must use an explicitly authorized process. Do not infer deployment or runtime state from a repository push.

---

## Platform Context

The following C4 System Context diagram provides the highest-level view of the Juliet's House Volunteer Platform and its relationships with users and external systems.

```mermaid
flowchart LR

%% Actors
Volunteer["👤 Volunteer"]
Staff["👥 Staff"]
Admin["🛠 Platform Administrator"]

%% Platform
Platform["🏠 Juliet's House Animal Rescue Volunteer Platform"]

%% External Systems
Pawlytics["🐾 Pawlytics"]
Google["📄 Google Workspace"]
Mailchimp["✉️ Mailchimp"]

%% Relationships
Volunteer -->|Uses| Platform
Staff -->|Uses| Platform
Admin -->|Maintains| Platform

Platform -.->|Future Official Record Integration| Pawlytics
Platform -->|Reads Organizational Information| Google
Platform -.->|Future Communications| Mailchimp

%% Styling
classDef actor fill:#d6ecff,stroke:#3b82f6,color:#000,stroke-width:2px;
classDef platform fill:#dff6dd,stroke:#2e7d32,color:#000,stroke-width:3px;
classDef external fill:#fff3d6,stroke:#d97706,color:#000,stroke-width:2px;

class Volunteer,Staff,Admin actor;
class Platform platform;
class Pawlytics,Google,Mailchimp external;
```

Implementation details such as workflow engines, AI models, databases, APIs, containers, and hosting infrastructure are intentionally omitted from this view.

---

## Intended Audience

This repository is intended for:

- Juliet's House Leadership
- Enterprise Architects
- Solution Architects
- Software Engineers
- Future Contributors
- Platform Administrators

Documentation is written to be technically accurate while remaining understandable to non-technical stakeholders whenever practical.

---

## Repository Structure

```text
docs/
    Core architecture documentation

docs/adr/
    Architecture Decision Records

docs/capabilities/
    Business capability documentation

docs/solution-design/
    Solution design for accepted capabilities

diagrams/
    C4, workflow, sequence, deployment, and data model diagrams

backlog/
    Discovery, proposals, and future enhancements

chatgpt/
    AI project configuration and supporting context

implementation/
    Approved platform source, focused tests, and implementation handoff documentation

```

---

## Architectural Principles

The platform is guided by several core architectural principles.

- AI augments people; it does not replace human judgment.
- Human approval is required before official organizational records are created or modified.
- Business capabilities are reusable and loosely coupled.
- Business logic is independent of user experiences and integrations.
- The Volunteer Platform may be the authoritative owner of business information created and managed by its own Business Capabilities. External Systems remain authoritative for records explicitly assigned to those systems. Physical storage location does not determine business authority.
- Human authorization governs business actions; routine notification of an already authorized outcome requires no separate manual approval. Existing Observation review and publication requirements remain unchanged.
- Documentation evolves alongside implementation.
- Architecture prioritizes maintainability over short-term convenience.
- The platform remains portable and deployment-agnostic.

---

## Documentation Philosophy

Documentation is treated as a first-class engineering artifact.

Architecture documentation is the authoritative source of truth for platform design.

Implementation should follow documented architectural decisions, with documentation evolving as the platform matures.

---

## Where to Start

### 👋 New to the Platform

Read these documents in order:

1. [Vision](docs/vision.md)
2. [Architecture](docs/architecture.md)
3. [Roadmap](docs/roadmap.md)
4. [Glossary](docs/glossary.md)
5. [Assumptions](docs/assumptions.md)

### 🏛 Understanding Architecture Decisions

Review the [Architecture Decision Records (ADRs)](docs/adr/).

### 🧩 Understanding Business Capabilities

Review the [Capability Documentation](docs/capabilities/README.md).

### 📊 Understanding Platform Behavior

Review the [architecture and workflow diagrams](diagrams/).

### ⚙️ Understanding Platform Operations

Operational documentation will be added as implementation responsibilities mature.

---

## Documentation Standards

Repository documentation follows the standards defined in:

- [Documentation Style Guide](docs/documentation-style-guide.md)
- [Diagram Standards](docs/diagram-standards.md)

These documents establish repository-wide conventions for writing, organization, terminology, and diagrams.

---

## Diagram Types

The repository supports multiple architectural viewpoints, including:

- C4 System Context Diagrams
- C4 Container Diagrams
- C4 Component Diagrams
- Business Workflow Diagrams
- Swimlane Diagrams
- Deployment Diagrams
- Sequence Diagrams
- Data Model Diagrams
- Capability Maps

---

## Current Platform Capabilities

Implemented and tested:

- Capture Field Observation
- Review Observation Report
- Publish Observation Report

Implemented:

- Knowledge Search

Partially implemented:

- Document Service — An initial implementation supports Observation documents. Use by other capabilities is not yet implemented.
- [Foster Care](docs/capabilities/foster-care.md) — Pieces 1a, 2, 1b, 3, 4a, and 4c are released and running on the server as of 2027-01-01 for one foster: sign-in, animals, photos, updates, health issues, and a redesign. [Intake](docs/adr/012-intake-in-the-platform.md) is built but not released.
- Volunteer Task Coordination — independent operational business information governed by [ADR-006](docs/adr/006-platform-owned-business-information.md). A Laundry-specific proof of concept exists. The full reusable capability is not implemented, and its solution design is incomplete.

Not implemented:

- Update Animal

Additional business capabilities and platform services will be introduced as organizational requirements mature.

---

## Contributing

Before contributing architecture documentation, please review:

- Documentation Style Guide
- Diagram Standards
- Existing Architecture Decision Records

Documentation should evolve alongside implementation and remain consistent with established architectural principles.

---

## Repository Status

This repository documents an actively evolving platform.

Architectural decisions, business capabilities, workflows, and integrations will continue to evolve through stakeholder collaboration and iterative platform development.

---

## Repository Goal

The goal of this repository is to provide a comprehensive, practical handoff describing:

- Why the platform exists.
- How it is organized.
- What capabilities it provides.
- Why architectural decisions were made.
- What has actually been implemented and validated.
- How contributors can configure, operate, troubleshoot, recover, and extend it.

Architecture and implementation are kept together here. Validation records are maintained privately. Deployment remains separate and is governed by the Docker Compose repository and its authorized deployment process.
