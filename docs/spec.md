---
context_id: calculator-spec
title: Calculator Specification
applies_to: [calculator, api, ui]
summary: API contract, UI behavior, and acceptance criteria for the calculator.
status: approved
approved_on: 2026-12-24
---

# Specification: JavaScript Calculator

**Intent:** [intent.md](intent.md)

## Architecture

An Express API performs calculations. A vanilla JavaScript UI built with Vite
calls the API. In production, GitHub Pages hosts the static UI and a separate
Node.js or container hosting provider runs the API. Development setup should
allow the UI to call the API without requiring a production build.
Local development and test dependencies, including a Playwright Chromium
browser, run in Docker Compose without requiring Node.js or npm on the host.

The UI build will use the deployed API's HTTPS URL and the correct GitHub
Pages base path, including the repository path for a project site. The API
will allow cross-origin requests from the configured UI origin using CORS.
Browser-visible configuration must not contain secrets.

## API contract

`POST /api/calculate` accepts a JSON object with:

- `operation`: `add`, `subtract`, `multiply`, or `divide`.
- `left` and `right`: JSON numbers that are finite.

Example request:

```json
{"operation": "add", "left": 2, "right": 3}
```

On success, return `200` and a JSON object containing the numeric `result`:

```json
{"result": 5}
```

Return `400` and a JSON object with a human-readable `error` for malformed
JSON, missing or invalid fields, division by zero, or a non-finite result.
For example:

```json
{"error": "Cannot divide by zero"}
```

Numbers use JavaScript floating-point arithmetic; decimal results are not
guaranteed to be exact. Both positive and negative zero count as zero for
division.

OpenAPI and Swagger UI support:

- Generate an OpenAPI 3 document from annotations maintained with the API
  implementation and serve it as JSON at `GET /openapi.json`.
- Serve Swagger UI at `/api-docs`, using that document to describe and try
  `POST /api/calculate`. The JSON endpoint also allows the document to be
  downloaded as a file.
- Document the request fields, supported operations, successful response,
  and `400` errors, including division by zero and non-finite results.
  Keep the annotations aligned with the API's actual behavior; generating
  the document does not validate requests.
- Make both endpoints available locally through the existing API service.
  Both are enabled by default wherever the API runs; restrict or disable
  access as needed before production deployment.

## UI behavior

- Provide labeled inputs for two numbers, an operation selector, and a
  calculate button.
- Reject empty inputs with a validation error rather than treating them as zero.
- Send a request to the API and display the returned numeric result without
  automatic rounding.
- Display an understandable error for invalid input, an API error, or a
  network failure. Do not display a stale result as the new answer.
- Support keyboard use and announce result and error updates to assistive
  technology.

## Acceptance criteria

1. All four operations produce the correct result for representative finite
   inputs, including negative numbers and zero where applicable.
2. Invalid requests, division by zero, and non-finite results produce the
   documented `400` response rather than an invalid numeric result.
3. A browser user can calculate and understand errors using a keyboard and
   labeled controls.
4. Unit, API functional, and browser tests cover successful and failing flows.
5. A k6 test checks API responses, latency, and error rate. Thresholds are
   selected after measuring a baseline in a documented environment.
6. Local documentation explains how to run the application and tests; CI runs
   the deterministic checks on pushes and pull requests.
7. Deployment documentation describes the GitHub Pages UI, separate API
   hosting, release approval, and rollback; an API hosting provider remains
   to be chosen.
8. Vitest produces a coverage report for application JavaScript, and a local
   SonarQube scan imports its LCOV report and displays analysis results.

## Observability and testing

Vitest tests calculation logic, Supertest exercises the HTTP API, and
Playwright tests the browser workflow. Playwright MCP may assist with UI
exploration and test authoring but is not required to run tests.

Vitest's V8 coverage provider will generate an LCOV report from unit and API
tests. Playwright browser tests do not automatically contribute to that
report. A locally hosted SonarQube instance and containerized scanner will
analyze the source and import the report; no external analysis service is
required.

k6 sends performance test metrics to Prometheus using the experimental
remote-write output; Grafana queries Prometheus for visualization. Docker
Compose will provide the local monitoring services. These test metrics do not
by themselves constitute production application monitoring.

## Open decisions

- API hosting provider, production monitoring, and release mechanism.
- CI performance baseline and any threshold adjustments after measurement.
- Coverage threshold after the first tests establish a baseline.
