---
context_id: calculator-deployment
title: Calculator Deployment
applies_to: [calculator, deployment, ci, release]
summary: GitHub Pages and API release, approval, and rollback procedures.
status: draft
updated_on: 2026-12-24
---

# Deployment

Deployment has not been performed. The production API Dockerfile is present,
and the UI build can be configured for GitHub Pages and a separate API origin.
GitHub Pages, API hosting, the production environment, the release workflow,
and provider-specific rollback procedures remain to be configured. Update this
guide with verified commands and links before the first release.

The implementation currently has no provider-specific release workflow or
automatic publishing. GitHub Actions only verifies builds and tests. The
OpenAPI document also still uses `http://localhost:3000` as its server URL;
production Swagger UI requires that URL to be configurable or updated before
deployment.

## Release preparation

1. Review the change and confirm the required CI checks pass. Record the
   application revision and the last known-good UI and API versions.
2. Build the UI with the correct GitHub Pages base path and the deployed API's
   HTTPS URL. For example, after `./dev.sh assemble`, run:

   ```bash
   docker compose run --rm --no-deps \
     -e VITE_BASE_PATH=/js-calc/ \
     -e VITE_API_URL=https://api.example.com \
     dev npm run build
   ```

   Replace the path with the actual repository path (or `/` for a user site)
   and the URL with the deployed API origin. The output is in `dist/`.
   These settings are embedded at build time; rebuild after changing them.
   Without `VITE_API_URL`, requests use the UI's origin, which requires a
   same-origin API or proxy. Browser-visible configuration must not contain
   secrets.
3. Package the API using the Dockerfile or the selected provider's
   supported Node.js deployment method. Configure its `PORT` and set
   `CORS_ALLOWED_ORIGINS` to the exact UI origin, for example
   `https://example.github.io` (no path or trailing slash). Multiple origins
   may be comma-separated. The default is an empty allowlist; the local Vite
   proxy does not require CORS. This setting is not authentication.
4. Obtain human approval for production release. Configure an enforceable
   approval gate in the selected deployment system; availability of GitHub
   environment protection depends on repository and plan settings.

   The [OpenAPI and Swagger UI endpoints](spec.md#api-contract) are enabled
   by default. Before release, decide whether to expose either endpoint in
   production and what access controls are appropriate; configure and verify
   those controls in the deployment environment. Update the OpenAPI server
   URL, which currently points to `http://localhost:3000`, for the deployed
   API before using Swagger UI in production.

## Release and verification

Deploy the API and publish the UI through GitHub Pages using their configured
release workflows. After both deployments, check that the UI loads at its
published path, a calculation succeeds, errors are displayed, and cross-origin
requests work. Record the deployed versions and outcome in the release or PR.

## Rollback

Before deploying, ensure the previous UI artifact or revision and API version
can be redeployed, and document the provider-specific procedure. If a
release fails, obtain the required human approval, restore the affected
component or components to the last known-good versions, and repeat the
release checks. Verify that the restored UI and API remain compatible.
Record the incident and follow-up actions in `docs/incidents/` when appropriate.
