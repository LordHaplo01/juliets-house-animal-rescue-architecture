# ADR-005: Reusable Document Service

## Status

Accepted

---

## Context

The Juliet's House Volunteer Platform allows volunteers to attach supporting documents, such as photographs and videos, while capturing field observations.

The implemented Document Service supports documents associated with Observation Reports. Future platform capabilities are expected to require document management as well, including:

- Official Intakes
- Foster Management
- Volunteer Management
- Adoption Records
- Knowledge Management
- Future organizational workflows

Managing documents independently within each Business Service would duplicate validation logic, storage logic, and future enhancements.

The platform uses a reusable architectural approach that separates document management from business-specific workflows. This need has been realized through the Document Service. Use by other capabilities is not yet implemented.

---

## Decision

The platform implements a reusable **Document Service** as an established Platform Service.

Business Services requiring document management consume the Document Service rather than implementing document handling themselves.

The Document Service is responsible for the technical management of documents.

Business Services remain responsible for determining when documents are required and how they relate to business artifacts.

---

## Responsibilities

The Document Service is responsible for:

- Validating supported file types
- Validating file size limits
- Persisting documents
- Generating storage references
- Returning document metadata
- Associating documents with business artifacts
- Abstracting physical storage implementation

The service provides a consistent document-management capability for multiple Business Services while remaining independent of storage technology.

The service does **not** implement business rules.

---

## Architectural Placement

```text
Experience Layer
        │
        ▼
AI Orchestration
        │
        ▼
Business Services
        │
        ▼
Document Service
        │
        ▼
Storage
```

The Document Service is a reusable Platform Service consumed by Business Services.

---

## Consequences

### Positive

- Eliminates duplicate document handling logic.
- Provides consistent document management across multiple Business Services.
- Keeps Business Services independent of storage technology.
- Simplifies future storage migrations.
- Enables future document capabilities without changing Business Services.
- Improves maintainability through separation of concerns.

### Negative

- Introduces an additional architectural component.
- Adds one additional service invocation during document processing.

These tradeoffs are considered acceptable given the expected growth of the platform.

---

## Future Evolution

Possible future enhancements to the Document Service include:

- Virus scanning
- OCR
- Image analysis
- Thumbnail generation
- Metadata extraction
- Duplicate detection
- Versioning
- Retention policies
- Cloud storage providers
- Document lifecycle management

These capabilities are not implementation commitments and may be added without changing Business Services.

---

## Alternatives Considered

### Store documents directly inside each Business Service

Rejected.

This duplicates technical responsibilities and increases maintenance effort.

---

### Integrate directly with cloud storage providers

Rejected.

Business Services should remain independent of storage technology.

Storage should remain an implementation detail managed by the Document Service.

---

## Related Documents

- Architecture
- ADR-002 – Reusable Business Services
- ADR-003 – Dedicated GraphQL Integration Layer
- ADR-004 – Observation-First Business Model
- Capture Field Observation
- Review Observation Report
- Publish Observation Report
- Documentation Style Guide
