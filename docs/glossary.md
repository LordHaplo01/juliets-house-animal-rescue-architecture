# Glossary

## Purpose

This glossary defines the common business and technical terminology used throughout the Juliet's House Volunteer Platform architecture.

These definitions establish a shared vocabulary for stakeholders, architects, developers, and future contributors.

---

## Audience

- Leadership
- Volunteers
- Architects
- Developers
- Future Contributors

---

# People

## Volunteer

A Juliet's House volunteer interacting with the Volunteer Platform to capture information, search organizational knowledge, or perform operational tasks.

---

## Staff

Authorized Juliet's House personnel responsible for reviewing observations, managing organizational records, administering platform capabilities, and maintaining organizational content.

---

## Platform Administrator

Technical administrator responsible for configuring, maintaining, monitoring, and extending the Volunteer Platform.

---

## Foster

A person who cares for an animal temporarily and maintains its Foster Care record.

---

## Health Director

The role that reviews and responds to Health Requests and may update any animal's Foster Care record. This role can adjust a Rescue Rule for one animal.

---

## Administrator

The role that manages people, access, and settings within Foster Care, and assigns animals to fosters. It is a business role and does not imply the technical responsibilities of a Platform Administrator.

---

## Role

A responsibility held by a person in the platform-wide list of people. A person can hold several roles or none, and each capability defines what a role may do. See [ADR-008](adr/008-platform-people-and-roles.md).

---

# Business Concepts

## Observation Report

The primary business artifact of the Observation capability. Other Business Capabilities may define and own independent business artifacts.

An Observation Report represents organizational working information collected during rescue activities. It may later inform the creation or modification of an official organizational record through a separate Intake process.

An Observation Report may contain one or many Animal Observations.

---

## Animal Observation

Information describing a single observed animal within an Observation Report.

Examples include:

- Species
- Estimated age
- Physical condition
- Behavior
- Color and markings
- Notes

Animal Observations may later inform official animal records through a separate Intake process.

---

## Human Review

Human verification appropriate to the business decision being made.

Volunteer responsibility-changing self-service actions require explicit confirmation. Authorized Task Coordinators may assign, reassign, and remove volunteers without additional volunteer confirmation; coordinator actions remain accurately attributed and auditable. Routine notification of an already authorized outcome requires no separate manual approval. External official-record modification retains applicable human review and authorization.

The reporter reviews and confirms a proposed Observation Report before it is published as organizational working information. A later human organizational review determines whether a published Observation Report should proceed toward Intake and an official organizational record.

---

## Publish

The process of making a reporter-confirmed Observation Report available as organizational working information for downstream organizational review.

Publishing an Observation Report does not create an Intake or an official animal record.

---

## Foster Care

The Business Capability for keeping a lasting record of each animal in foster care and asking for help when something needs attention. It is the first slice of Foster Management. It is architecturally accepted. Pieces 1a, 2, 1b, 3, 4a, and 4c are released and running on the server as of 2027-01-01 for one foster: sign-in, animals, photos, updates, health issues, and a redesign. Intake is built but not released.

---

## Animal Page

The page in the Foster Care web experience for tracking one animal. It shows a large photo, followed by weight, health information, care schedule, and history. It is not a social feed.

---

## Intake Report

The platform's stored form of an Observation Report. It records where and when animals were found, who recorded it, and the person's own description, and it links to the platform animal records created with it. It is working information. It is built but not released. See [ADR-012](adr/012-intake-in-the-platform.md).

**"Intake" on screen** means adding an Intake Report in Foster Care. It is not Official Animal Intake.

---

## Official Animal Intake

The later human process by which the organization reviews information and creates or updates an official animal record in Pawlytics. In documents about the Observation capability, "Intake" without another word has this meaning. It is not designed or built.

---

## Foster Assignment

Who fosters an animal, and from when. An animal has one current foster or none, and earlier assignments are kept.

---

## Animal Identifier

The identifier the platform gives each animal. A Pawlytics identifier is optional and separate. See [ADR-007](adr/007-platform-animal-identity.md).

---

## Update

Anything a foster chooses to record about an animal at a point in time, such as a photo, note, or weight. This is different from Update Animal, which concerns official records.

---

## Care Status

Whether an animal is in care or how it left care: adopted, transferred to another foster, returned to the rescue, or died. Earlier statuses are kept.

---

## Care Schedule

The Rescue Rules and Foster Reminders that apply to one animal, showing what is due or overdue. It never blocks saving an Update.

---

## Rescue Rule

Care that the organization expects for animals of a species and age range, set by an Administrator. A foster cannot change or remove it. The Health Director or an Administrator can adjust it for one animal.

---

## Foster Reminder

A reminder that a foster adds for one animal. It is separate from Rescue Rules.

---

## Channel

A shared area for raising Requests about one subject, such as Health, Adoption, or Laundry. Foster Care Version 1 uses Health and Adoption. It has an owner, a configured message, default recipients, and its own tracking rules. See [ADR-010](adr/010-shared-channels-and-requests.md).

A communication channel, such as SMS or email, is a way to deliver messages and is not a Channel in this sense.

---

## Request

A question or concern raised in a Channel. It has a subject, status, participants, conversation, photos, and history.

A Request is not a Task and does not replace a phone call for urgent concerns.

---

## Health Issue

Something about one animal's health that is followed over time, such as an injury. It is open, watching, or resolved, and Updates can be linked to it as check-ins. It is a record, not a diagnosis or a conversation. A Health Request asks other people for help.

---

## Health Request

A Request about an animal's health. It belongs to that animal and stays in its history.

---

## Adoption Request

A Request about an animal's adoption. It works like a Health Request and does not include adoption details about people.

---

## Participant

A person or role added to a Request. Being a participant does not assign responsibility. A person added by name and email joins the platform-wide list of people with no role and no sign-in.

---

## Organization Settings

The rules, choices, contacts, checklists, messages, units, and branding that can differ between organizations. Each organization has its own deployment and data. See [ADR-009](adr/009-separate-deployment-per-organization.md).

---

# Platform Concepts

## Volunteer Platform

The collection of user experiences, optional AI Orchestration, Business Services, Platform Services, workflows, and Integration Services that support Juliet's House Animal Rescue operations.

Conversational AI is one experience within the platform rather than the platform itself.

External Systems interact with the Volunteer Platform but remain outside its boundary.

---

## Authentication Integration

The replaceable mechanism through which a user proves their identity to the platform. Authentication does not determine volunteer eligibility or coordinator permissions.

---

## Authentik

The identity provider used by the current self-hosted proof-of-concept deployment. Its use is not a permanent Volunteer Platform dependency.

---

## Traefik

The reverse proxy used by the current proof-of-concept deployment to route requests and invoke authentication middleware. It is not a permanent Volunteer Platform dependency.

---

## n8n

The current workflow implementation engine. It may host workflow-backed experiences and coordinate calls to Business Services; it is not the identity authority or the source of business permissions. Volunteers do not need n8n accounts.

---

## Deployment Repository

The existing Docker Compose repository, designated as the sole authorized deployment mechanism for the current environment. A source or architecture commit does not itself establish deployment or runtime activation.

---

## AI Assistant

A conversational interface responsible for interacting with users, interpreting intent, collecting information, and orchestrating business capabilities.

The AI Assistant does not implement business rules or persist organizational data.

---

## Business Service

A reusable organizational capability implementing a discrete business function.

Examples include:

- Capture Field Observation
- Review Observation Report
- Publish Observation Report
- Knowledge Search

Business Services are independent of user interfaces and remain authoritative for business rules and state transitions.

---

## Business Authority

Responsibility for governing the meaning, business rules, and state transitions of information. Physical storage location does not determine business authority.

---

## Platform-Owned Business Information

Business information created and managed by the platform's own Business Capabilities for which the Volunteer Platform is authoritative. External Systems retain authority over records explicitly assigned to them, including official animal records in Pawlytics. See [ADR-006](adr/006-platform-owned-business-information.md).

---

## Supporting Technical State

Information supporting business operations, such as SMS interaction context, pending confirmations, communication delivery state, audit evidence, and integration correlation identifiers. It may be platform-managed but remains distinct from authoritative business state.

---

## Platform Service

A reusable technical capability that supports one or more Business Services.

Platform Services encapsulate shared technical functionality that is independent of any single business capability.

Examples include:

- Document Service
- Configuration Service
- ID Generation Service
- Notification Service

Platform Services do not implement business rules.

---

## Document Service

A Platform Service responsible for managing supporting documents associated with business artifacts.

An initial implementation supports Observation documents. Use by other capabilities is not yet implemented.

Responsibilities include:

- Document validation
- Storage abstraction
- Metadata management
- Returning storage references

Business Services determine when documents are required. The Document Service manages their technical lifecycle.

---

## Workflow

An implementation of a Business Service that may orchestrate one or more Platform Services and Integration Services.

The current implementation uses n8n workflows, although the architectural concept is independent of any specific workflow platform.

---

## Tool

A Business Service exposed to the AI Assistant for invocation during a conversation.

---

# External Systems

## Pawlytics

The primary animal management system used by Juliet's House Animal Rescue and the authoritative system of record for official animal records.

---

## Knowledge Base

Organizational documentation indexed for semantic search.

The Knowledge Base provides organizational information to volunteers and staff without replacing official organizational records.

---

## Mailchimp

External communication platform used by Juliet's House.

Future integration scope remains under evaluation.

---

# Technical Concepts

## RAG (Retrieval-Augmented Generation)

A technique allowing the AI Assistant to retrieve relevant organizational documentation before generating a response.

---

## Vector Database

A database optimized for semantic similarity search.

The current implementation uses Qdrant.

---

## GraphQL Service

An internal integration service responsible for authenticated communication with external GraphQL APIs.

This service abstracts third-party implementations from business services.

---

# Architecture Concepts

## Architecture Decision Record (ADR)

A document capturing an important architectural decision, its context, alternatives considered, and rationale.

---

## C4 Model

A hierarchical architecture modeling approach consisting of:

- Context
- Containers
- Components
- Code

Used throughout this repository to communicate the platform architecture.

---

## Layered Architecture

An architectural style that separates the Experience Layer, optional AI Orchestration Layer, Business Services Layer, Platform Services Layer, Integration Services Layer, and External Systems Layer into six well-defined layers with clearly defined responsibilities.

Business capabilities communicate through these layers while remaining loosely coupled and independently maintainable.
