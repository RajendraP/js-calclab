---
context_id: calculator-plan
title: Calculator Implementation Plan
applies_to: [calculator, implementation, testing, deployment]
summary: Implementation order, verification, risks, and open decisions.
status: approved
approved_on: 2026-12-24
---

# Implementation Plan: JavaScript Calculator

Project tooling, the calculator API, and the UI are implemented. The UI and
its production-style configuration have been tested locally and in Docker;
production deployment remains pending.

**Inputs:** [intent.md](intent.md) and [spec.md](spec.md)

## Order of work

Mark each item complete after implementation and applicable local verification.
External verification that depends on repository or deployment setup is tracked
separately below.

1. [x] Set up a Docker Compose development environment with Node.js, npm,
   Express, Vite, Vitest, Supertest, and Playwright. Add project commands and
   `AGENTS.md` with verified conventions.
2. [x] Implement calculation and validation logic and the Express API in
   `src/api/`. Add focused unit tests in `tests/unit/` and HTTP tests in
   `tests/api/`.
3. [x] Build the accessible UI in `src/ui/` and connect it to the API in
   development and production. Configure the GitHub Pages base path, API URL,
   and API CORS policy. Add browser tests in `tests/ui/`; use Playwright MCP
   to explore the UI when available. Playwright MCP exploration remains
   unverified and is optional.
4. [x] Add Vitest V8 coverage for unit and API tests, including a persisted
   LCOV report. Measure and document a baseline before choosing a threshold.
5. [x] Add a local Docker-based SonarQube server and scanner. Import the LCOV
   report, inspect analysis results, and document setup and access. A local
   scan imported coverage and passed its quality gate; existing issues remain
   available for review.
6. [x] Add a k6 test in `tests/performance/` and local Prometheus and Grafana
   configuration in `monitoring/` and `compose.yaml`. Measure a baseline
   before deciding thresholds. The isolated test and monitoring stack were
   verified locally, and a learning baseline is documented in
   [testing.md](testing.md#performance-baselines). Learning thresholds now
   apply to p90, p95, and p99 request duration.
7. [x] Add `.github/workflows/ci.yml` for dependency installation, tests, and
   the UI build. Keep longer load tests separate from routine CI. The workflow
   and downloadable test reports are configured and checked locally; GitHub
   execution and branch protection await repository setup.
8. [x] Add an API `Dockerfile` and document local setup, testing, GitHub Pages UI
   deployment, separate API deployment, rollback, and operations in the
   README and appropriate `docs/` files. Provider selection and verified
   provider-specific deployment remain separate external work. The production
   Dockerfile and implementation-independent guides are present.
9. [x] Add runtime dependencies for generating OpenAPI from API annotations
   and serving Swagger UI. Update the manifest and lockfile using Docker,
   document the calculator route, generate JSON and YAML schema files, and
   expose the endpoints specified in
   [spec.md](spec.md#api-contract). Add API tests and update the README and
   testing guide with verified local commands.

Additional completed work includes the Docker-backed `dev.sh` lifecycle,
API request logs, and combined Allure reports for unit, API, and UI tests.
The complete build is gated on SonarQube. A local scan passed its quality gate.
Publishing remains an explicit, unconfigured placeholder.

An optional local API monitoring experiment is documented in
[operations.md](operations.md#local-monitoring-experiment). It is isolated
from the development and load-test stacks and does not replace production
monitoring.

## Verification

- Run unit and API tests for calculation and error cases, including malformed
  JSON, division by zero, and non-finite values.
- Run Playwright tests for successful calculations, invalid input, and API
  errors; check keyboard and accessible labels.
- Run unit and API tests with coverage and confirm the LCOV report includes
  application source files. Verify a local SonarQube scan imports the report.
- Run the production UI build with the intended GitHub Pages base path and
  API URL. Verify the deployed UI can reach the separately hosted API using
  the configured CORS policy.
- Run the k6 scenario in a controlled environment and verify that Prometheus
  receives metrics and Grafana can display them.
- Verify CI executes its checks on pushes and pull requests once the project
  is hosted on GitHub.
- Verify the OpenAPI document is valid and matches representative API
  responses, and that Swagger UI is available and loads the document.

## Future work

- [ ] Choose API hosting; configure GitHub Pages, release approval,
  publishing, and provider-specific deployment and rollback.
- [ ] Set production UI/API URLs and CORS; decide access to OpenAPI and Swagger
  UI; verify the deployed application.
- [ ] Configure production monitoring, alerts, and operational ownership.

## Risks and decisions

- Floating-point rounding requires clear expectations in tests and UI.
- Docker with Compose is a local prerequisite; the development image provides
  Node.js, npm, and the Chromium browser.
- Performance results vary by environment; do not choose arbitrary
  production targets.
- Verify the ephemeral performance job and artifact export on GitHub Actions;
  revisit isolation and cleanup before using self-hosted runners.
- Coverage thresholds are undecided; Playwright browser execution does not
  automatically contribute to Vitest coverage.
- API hosting and production monitoring remain undecided. Do not deploy or
  run load tests against production without approval.
- Decide whether to expose the OpenAPI and Swagger UI endpoints in production
  and what access controls are appropriate.

Update this plan if implementation or verification changes.
