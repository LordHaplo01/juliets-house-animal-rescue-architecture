# ADR-007: Platform Animal Identity

## Status

Accepted

---

## Context

Foster Care needs a lasting record for each animal. Later capabilities, such as Intake, Adoption, and Task Coordination, may need to refer to the same animal.

Pawlytics is authoritative for official animal records, but no Pawlytics integration exists. A foster may also need to start a record before an official record is known. If a Pawlytics identifier were required, Foster Care could not be used until that integration was available.

---

## Decision

The platform gives each animal its own identifier. Capabilities use it to refer to the animal.

A Pawlytics identifier is optional and can be added later. Adding, correcting, or removing it does not change the platform identifier or the animal's history.

Pawlytics remains authoritative for official animal records, including the official adoption record. A platform animal record is organizational working information. Creating one does not create or modify an official record.

---

## Consequences

### Benefits

- Foster Care is useful before any Pawlytics integration exists.
- An animal keeps one history across capabilities and changes in care.
- A change to the external system does not change platform references.

### Tradeoffs

- The platform and Pawlytics may hold different information about the same animal. The platform must not present its record as the official one.
- Duplicate platform records are possible and will need a way to be found and corrected.
- Linking an animal to its Pawlytics record requires a person to confirm the match until an integration is designed.

---

## Alternatives Considered

### Use the Pawlytics identifier as the platform identifier

Rejected. It would make every capability depend on an integration that does not exist and on a record that may not yet have been created.

### Let each capability identify animals separately

Rejected. An animal's history would be divided between capabilities and would be difficult to combine later.

### Identify animals by name

Rejected. Names can be shared, changed, or unknown.

---

## Relationship to Existing ADRs

- [ADR-003 — Dedicated GraphQL Integration Layer](003-dedicated-graphQL-integration-layer.md): any future Pawlytics communication remains behind this layer.
- [ADR-004 — Observation-First Business Model](004-observation-first-business-model.md): unchanged. This decision does not define how an Observation relates to an animal record or to Intake.
- [ADR-006 — Platform-Owned Business Information](006-platform-owned-business-information.md): supplies the ownership principle applied here.

## Related Documents

- [Foster Care](../capabilities/foster-care.md)
- [Architecture](../architecture.md)
