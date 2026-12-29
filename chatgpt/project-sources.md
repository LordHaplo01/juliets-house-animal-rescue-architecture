# ChatGPT Project Sources

The following documents should be uploaded into the ChatGPT Project whenever they change.

## Core Architecture

- README.md
- docs/vision.md
- docs/architecture.md
- docs/roadmap.md
- docs/glossary.md
- docs/assumptions.md
- docs/diagram-standards.md
- docs/documentation-style-guide.md

## Governance

- docs/CONTRIBUTIONS.md

## Business Capability Documentation

Upload the entire `docs/capabilities/` folder.

## Architecture Decisions

Upload the entire `docs/adr/` folder.

## Backlog

Upload the entire `backlog/` folder.

Backlog items provide architectural context for capabilities currently progressing through the architecture-first process but are **not** considered accepted architecture.

## Diagrams

Upload the Markdown/Mermaid diagram documents in `diagrams/observation/`.

README.md already contains the sole authoritative System Context diagram. Do not add or recreate a separate System Context source.

Rendered copies are not required unless a future visual need specifically requires them.

## Implementation and Handoff

Upload `implementation/README.md` and the relevant source under `implementation/workflows/` and `implementation/database/` when they change. These are the canonical sanitized application sources, not a deployment mechanism. Validation records are maintained privately and must not be uploaded.

Do not upload private configuration, credentials, browser state, raw execution results, or local test artifacts.

## Future

As the repository evolves, additional documentation may become useful, including:

- Solution Designs
- Implementation documentation
