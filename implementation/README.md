# Volunteer Platform implementation source

This directory is part of the canonical, publicly mirrored architecture repository. It contains approved platform source and focused tests; it is not a separate application repository or a deployment mechanism.

## Current implementation

The first Volunteer Task Coordination proof of concept is Laundry. Its source is in [`workflows/task-coordination/`](workflows/task-coordination/README.md), with the transactional Business Service schema and rollback smoke test in [`database/`](database/).

Foster Care is in [`foster-care/`](foster-care/README.md). Pieces 1a, 2, 1b, 3, 4a, and 4c are released and running on the server as of 2027-01-01 for one foster: sign-in, animals, photos, updates, health issues, the desktop layout, the weight chart, and a redesign. Intake is built but not released. Its optional assistant is an n8n workflow in [`workflows/intake-assist/`](workflows/intake-assist/README.md). The rest of this document describes Laundry.

The operational need is to reduce manual group-text coordination and make volunteer responsibility and coverage visible. Laundry is an ad hoc initial Task Type; the accepted business rules and broader scope are in the [capability specification](../docs/capabilities/volunteer-task-coordination.md) and [discovery backlog](../backlog/001-volunteer-task-coordination.md). Volunteer commitment and withdrawal require explicit confirmation. Closing/canceling a Task ends recruitment and preserves history without claiming work was completed; cancellation notification is required by the business rules but no SMS/email delivery is implemented.

The current flow is:

```text
Volunteer browser
    -> shared Volunteer Platform entry point
    -> Traefik / Authentik authentication boundary
    -> n8n workflow
    -> PostgreSQL Task Coordination Business Service
```

The workflow serves the mobile-friendly page and its same-origin API. The n8n workflow acts as an implementation component; the transactional Business Service owns permission checks, task state, and volunteer commitments. The current PoC expects an identity header supplied by its authentication proxy and stores permissions against the resolved identity. Volunteers do not need n8n accounts. n8n editor access is a separate administrative boundary.

Traefik and Authentik are current deployment choices, not permanent platform dependencies. The platform architecture requires replaceable authentication integration and independent business authorization; no future identity product or migration has been selected. The current PoC's direct Authentik header contract is an implementation detail to replace if the provider changes.

## Configuration and operations

- The workflow depends on the existing n8n deployment, a privately configured PostgreSQL credential, the installed Task Coordination schema, and protected ingress that strips caller-supplied identity headers before supplying trusted identity.
- The checked-in workflow JSON deliberately omits n8n credential references. Its local `active` field is export metadata and is not evidence of the deployed workflow's publication or activation state. Preserve existing credentials and lifecycle state only through an explicitly authorized n8n update process.
- The existing Docker Compose repository is the only authorized deployment mechanism. It owns shared infrastructure and routing deployment. Commits here do not update Traefik, deploy containers, update the n8n workflow, or publish/activate it.
- No automatic source-to-n8n workflow update mechanism is defined in this repository. Do not treat a source push as deployment.
- The database SQL requires the operator to supply and verify `expected_database` and `expected_role` out of band. Apply schema changes only through an owner-approved database process. The smoke test writes synthetic rows inside a transaction and rolls them back; run it only against an explicitly approved non-production test target.
- Keep credentials, identity mappings, account selectors, UIDs, browser state, and execution outputs outside this publicly mirrored repository.

## Current state and limitations

Laundry is a proof of concept and is not approved for production use. Validation records are maintained privately.

The local structural and browser-client tests cover workflow wiring, identity-boundary validation, response handling, UI role panels, and safe rendering. They run against local source only and do not exercise a deployed system.

The implementation supports Laundry only. The broader reusable Task Coordination capability, additional Task Types, coordinator assignment/reassignment, Audit and Notification Services, and SMS/email delivery remain incomplete.

## Recovery and extension

Rebuild the reviewable workflow JSON from the HTML, client, and node source with the local builder, then run both focused Node tests. The builder performs no network or database operation. Review generated diffs and confirm credential references remain absent before using the established, separately authorized workflow-update process.

The schema and workflow source are the recovery inputs for the application objects and n8n logic. Database backups and runtime infrastructure recovery are governed by their respective authorized operational procedures; this repository does not replace them.

Extend this capability only after updating the accepted capability documentation and completing the needed solution design. Keep business authorization in the Business Service; do not add task-specific identity providers, n8n volunteer accounts, or new deployment services. A new task experience should use the shared platform boundary rather than create a task-specific application boundary.
