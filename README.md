# JS CalcLab

A learning project for building a simple calculator with a JavaScript API, a
browser UI, automated tests, and a planned deployment workflow.

**Status:** The initial intent, specification, and implementation plan were
approved on 2026-12-24. The calculator UI, API, and their tests are
implemented. A CI workflow is configured but cannot be verified on GitHub
until it is pushed and run on GitHub.

## Goals

- Learn how a browser UI communicates with an HTTP API.
- Practice input validation, error handling, and accessible UI design.
- Write unit, API functional, and end-to-end UI tests.
- Explore code coverage and local SonarQube analysis.
- Learn performance testing and visualize test metrics.
- Experiment locally with API metrics and alerting.
- Run checks automatically with GitHub Actions.
- Prepare an application for deployment.

## AI-native development lifecycle

This project follows the six stages of the
[AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook).
AI can help draft artifacts, implement changes, and investigate issues; a human
remains responsible for decisions, review, and release approval.

| Stage | Artifacts and handoff |
| --- | --- |
| **Plan** | [`docs/intent.md`](docs/intent.md) records the goals, scope, constraints, success criteria, and open questions. A human approves the intent. |
| **Design** | [`docs/spec.md`](docs/spec.md) turns the intent into an API contract, UI behavior, architecture, and testable acceptance criteria. A human approves the design. |
| **Build** | [`docs/plan.md`](docs/plan.md) describes the implementation order, expected files, risks, and verification. After approval, code and tests are written; `AGENTS.md` records project conventions for coding agents. |
| **Test** | Tests live under `tests/unit/`, `tests/api/`, `tests/ui/`, and `tests/performance/`; [testing.md](docs/testing.md) describes commands, coverage, SonarQube, and CI verification. |
| **Deploy** | The GitHub Actions workflow, API `Dockerfile`, and [deployment.md](docs/deployment.md) cover checks and implementation-independent packaging, release, and rollback procedures. An API provider and the first verified production deployment remain to be selected and completed. Production releases require human approval; a solo repository can require PR checks without another person's approval. |
| **Maintain** | `monitoring/` and [operations.md](docs/operations.md) cover local test metrics, troubleshooting, and incident follow-up. Production monitoring and operational ownership remain to be configured. Incident records under `docs/incidents/` can lead to regression tests or a new intent. |

The initial calculator will have one set of intent, spec, and plan artifacts;
substantial later changes can have their own. Test results and review findings
will remain in CI runs and pull requests rather than generated reports in the
repository. Automated agent evaluations and autonomous incident response are
future options, not prerequisites for the initial application.

The lifecycle documents use YAML front matter to identify their scope, summary,
status, and relevant dates. This metadata is descriptive; tools do not
automatically select or load documents based on it.

## Project stack

| Area | Tool | Purpose |
| --- | --- | --- |
| Development | Docker Compose, Node.js 24 and npm | Run the project and its dependencies in a container |
| API | Express | Handle calculation requests |
| UI | Vanilla JavaScript and Vite | Build and serve the browser interface |
| Unit tests | Vitest | Test calculation and validation logic in isolation |
| API functional tests | Supertest | Exercise HTTP responses and error handling |
| UI tests | Playwright | Test complete interactions in a browser |
| UI test authoring | Playwright MCP | Optionally help an assistant explore the UI and write tests |
| Quality checks | ESLint, TypeScript `checkJs`, Prettier | Lint, type-check JavaScript, and validate formatting |
| Coverage | Vitest V8 coverage | Measure application code exercised by tests |
| Code analysis | SonarQube | Analyze source code and import coverage |
| Performance tests | k6 | Generate API traffic and check correctness and HTTP failures; no latency threshold is enforced |
| Metrics | Prometheus | Store performance test and experimental API metrics |
| Dashboards and alerts | Grafana, Alertmanager | Visualize metrics and try local alerts |
| CI | GitHub Actions | Run checks on pushes and pull requests |
| UI deployment | GitHub Pages | Host the built static UI |
| API deployment | Docker and a Node.js hosting service | Package and run the API |

Using vanilla JavaScript keeps the project focused on language and web
fundamentals before introducing a UI framework.

## Project structure

The directories below organize the application and its tests.

```text
src/api/             API source
src/ui/              Browser UI source
schema/              Generated OpenAPI document
tests/unit/          Unit tests
tests/api/           API functional tests
tests/ui/            Playwright tests
tests/performance/   k6 tests
docs/                Lifecycle artifacts and draft operational guides
docs/incidents/      Incident records
monitoring/          Local Prometheus, Grafana, and Alertmanager configuration
.github/workflows/   GitHub Actions workflows
```

## Getting started

Install Docker with Compose, then run this from the project directory:

```bash
./dev.sh run
```

The launcher starts the UI and API, then prints local and best-effort network
URLs. The detected network address may not be reachable from another device
when using a VPN or an isolated network. Stop services started by the launcher
with Ctrl+C. The default exposes the UI on the laptop's network interfaces, so
use it only on a trusted network. For localhost-only access, run
`DEV_BIND_ADDRESS=127.0.0.1 ./dev.sh` instead.

From another terminal in the project directory, follow API logs or restart the
API after changing its source:

```bash
docker compose logs -f api
docker compose restart api
```

Press Ctrl+C to stop following the logs without stopping the API.
After dependency changes, rebuild and recreate the API instead of only
restarting it:

```bash
docker compose up -d --build api
```

Use `./dev.sh check`, `./dev.sh test unit`, `./dev.sh test api`,
`./dev.sh test ui`, or `./dev.sh test coverage` for the implemented checks
and tests. The coverage command writes `artifacts/coverage/lcov.info`. See the
[testing guide](docs/testing.md) for the lifecycle and its current limitations.
Node.js and npm are not required on the host.

Run `./dev.sh test report` for a combined Allure report of the unit, API, and
UI tests. Open the HTML file printed by the command in a browser.

The [CI workflow and branch-protection setup](docs/testing.md#github-actions)
describe pull-request checks and downloadable reports.

For the optional, isolated API monitoring experiment, run
`./dev.sh observe start`. See the [monitoring guide](docs/monitoring.md)
for configuration, dashboards, alerts, and shutdown instructions. It does not
monitor the normal development API or a production deployment.

For local code analysis, start SonarQube and create an analysis token as
described in the [testing guide](docs/testing.md#local-sonarqube), then run
`./dev.sh analyze`. The dashboard is at <http://localhost:19000>.

The UI sends calculation requests through the Vite development proxy to the
API. The API also listens at `http://localhost:3000`; see the
[specification](docs/spec.md#api-contract) for request and response examples.
Production UI build settings and API CORS configuration are described in the
[deployment guide](docs/deployment.md#release-preparation).

The API provides [Swagger UI](http://localhost:3000/api-docs/) for trying
requests and an [OpenAPI document](http://localhost:3000/openapi.json). The
same document is stored as [`schema/openapi.json`](schema/openapi.json) and
[`schema/openapi.yaml`](schema/openapi.yaml).
API annotations are the source of truth. Run the unit and API suites and update
both files automatically with:

```bash
./dev.sh test core
```

The files are updated only if both suites pass. `./dev.sh test` also updates
them before running UI tests; individual `test unit` and `test api` commands
do not update them. API tests check that the files match the served document.
Both endpoints are enabled wherever the API runs. Decide on access controls
before deploying to production, and update the documented server URL for the
deployment; it currently points to `http://localhost:3000`.
