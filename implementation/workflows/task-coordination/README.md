# Laundry Task Coordination proof of concept

Laundry is the first implemented use case within the reusable Volunteer Task Coordination capability. This proof of concept is intentionally narrower than the accepted capability specification.

## Source map

| File | Purpose |
| --- | --- |
| `JH_TASK_Coordination_Laundry_DEV.json` | Reviewable n8n workflow export; credential references are excluded |
| `build_workflow.cjs` | Rebuilds the workflow JSON from its source files without network or SQL access |
| `laundry.html`, `laundry-client.js` | Mobile-friendly page and browser behavior |
| `validate-request.js` | Validates request shape and obtains identity only from the proxy-supplied header |
| `format-response.js` | Normalizes safe Business Service responses |
| `test_workflow.cjs` | Checks workflow graph, identity handling, input validation, and response formatting |
| `test_client.cjs` | Checks role-specific UI, safe rendering, confirmations, and operation mappings |

## Local checks

From this directory:

```powershell
node build_workflow.cjs
node test_workflow.cjs
node test_client.cjs
```

The builder rewrites the reviewable workflow JSON. Inspect the diff afterward. The JSON must not contain an n8n credential object or credential ID. These commands validate local source only; they do not contact n8n, update a deployed workflow, publish it, or change its lifecycle state.

## Request and authorization boundary

The intended entry point is `https://juliets-house.michaelramon.net/`, with API requests to same-origin `POST /api`. Access to the shared platform host must be restricted through Authentik to an approved user group; group access does not grant coordinator business permissions. The n8n workflow expects an identity header supplied by the trusted ingress; it does not accept identity or permission claims from the request body. Business Service authorization maps the authenticated identity to configured volunteer/coordinator permissions. The database—not the page or n8n editor login—enforces those business permissions.

The HTTP identity header is trustworthy only when the deployed ingress overwrites caller-supplied identity headers and direct backend access cannot bypass the protection. Volunteer access must not grant n8n editor access, and volunteers do not require n8n accounts.

The routing design sends the shared-host `/` and `/api` paths to the existing n8n service, rewriting them to the workflow's page and API webhook paths. Both routes must strip caller-supplied `X-authentik-*` headers before the shared Authentik forward-auth chain, which supplies the Authentik response headers, including `X-authentik-uid`. The `/outpost.goauthentik.io/` callback requires a separate route to Authentik that does not use forward-auth, to avoid recursion.

## Troubleshooting guide

| Symptom | Boundary to inspect |
| --- | --- |
| `401` from bootstrap | Confirm the request used the protected platform route and the proxy supplied the expected identity header. Do not add identity claims to the request body. |
| `403` for a business operation | Check the Business Service's configured principal permissions and volunteer eligibility; Authentik group membership only gates access to the application. |
| `404` at the page or `/api` | Verify the approved route was deployed and loaded, its path/method matches the request, and the expected n8n webhook version is available. A 404 alone does not identify which part failed. |
| `503` from the API | Check the n8n-to-PostgreSQL connection and Business Service response; database details and credential values remain private. |
| Page renders but API calls fail | Check that the page is served at the shared host and sends requests to same-origin `/api`; do not direct volunteers to the n8n hostname. |

The implemented operations include bootstrap and coordinator task listing, plus the Laundry task and commitment actions represented by the UI. This repository's real-service browser harness was not migrated because it submits create, claim, withdraw, close, and cancel requests through an external bridge. Do not run that historical harness against real business data.

## Configuration and lifecycle

The workflow calls the existing PostgreSQL Business Service and depends on a privately configured n8n credential. The public workflow export intentionally omits credential references; an authorized workflow update must preserve the existing deployed credential binding. Do not add credential IDs, passwords, tokens, UIDs, or identity mappings to this repository.

The source export's `active` value is local export metadata and does not describe a deployed workflow. No workflow lifecycle operation is part of local build or test commands.

Source updates in this repository do not deploy routing or update n8n. The Docker Compose repository is the sole authorized deployment mechanism for infrastructure. Workflow updates require a separately authorized n8n process; no automatic import or synchronization is configured here.

## Validation status

Laundry is a proof of concept and is not approved for production use. Validation records are maintained privately.

The local checks above cover source only. They must not be presented as proof of deployed routing, authentication, or authorization behavior.
