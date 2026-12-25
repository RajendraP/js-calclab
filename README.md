# JS CalcLab

A learning project with an Express calculator API, a vanilla JavaScript UI,
automated tests, and local monitoring. Docker Compose provides Node.js 24 and
the development tools; Node.js and npm are not required on the host.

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
| **Test** | Tests live under `tests/unit/`, `tests/api/`, `tests/ui/`, `tests/integration/`, and `tests/performance/`; [testing.md](docs/testing.md) describes commands, coverage, SonarQube, and CI verification. |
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
| Performance tests | k6 | Generate API traffic and check correctness, HTTP failures, and latency |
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
tests/integration/   Packaged application tests
tests/performance/   k6 tests
docs/                Lifecycle artifacts and draft operational guides
docs/incidents/      Incident records
monitoring/          Local Prometheus, Grafana, and Alertmanager configuration
.github/workflows/   GitHub Actions workflows
```

## Run locally

Install Docker with Compose, then run from the project root:

```bash
./dev.sh run
```

Open the [UI](http://localhost:5173/), [API](http://localhost:3000), or
[Swagger UI](http://localhost:3000/api-docs/). The launcher follows logs;
Ctrl+C stops services it started, leaving previously running services alone.
The UI listens on all network interfaces by default. On an untrusted network,
use `DEV_BIND_ADDRESS=127.0.0.1 ./dev.sh run` for localhost-only access.

```bash
./dev.sh stop       # Stop the development UI and API
./dev.sh restart    # Restart the development API after source changes
./dev.sh help       # Show every command and its prerequisites
```

## Build and test

These commands are chained: calling a later command runs its prerequisites.
Running commands separately repeats those prerequisites.

| Command | Includes |
| --- | --- |
| `./dev.sh assemble` | Validate Compose and build the development image with locked dependencies |
| `./dev.sh check` | Assemble, lint, type-check, and check formatting |
| `./dev.sh unit` | Check, run unit/API coverage, and update OpenAPI files |
| `./dev.sh sonar` | Unit stage and SonarQube analysis and quality gate |
| `./dev.sh build` | Unit stage, Sonar, UI build, API image build, and image smoke test |
| `./dev.sh test` | Build plus UI and packaged API/UI integration tests |
| `./dev.sh perftest` | Build plus k6 performance tests; skips integration tests |
| `./dev.sh package` | Build once, run integration, performance, and alert-rule tests |

Use **`./dev.sh package`** for the complete local workflow. It tests the same
API image built earlier in the run, then removes its temporary integration and
performance deployments. Reports remain in `artifacts/integration/` and
`artifacts/performance/`. Checks and tests stop the chain on failure.

SonarQube analysis and quality-gate failures are **warnings** in `build`,
`test`, `perftest`, and `package`; those chains continue. Run `./dev.sh sonar`
to make a Sonar failure return a failing exit status. A successful package
therefore does not guarantee a passed Sonar quality gate.

The API image is tagged `js-calc-api:local` before testing. If a later test
fails, the tag may remain; consider its tests passed only after `package`
succeeds. The UI build is in `dist/`. Publishing is not configured;
`./dev.sh push` fails without pushing.

### Individual tests and cleanup

```bash
./dev.sh test core       # Unit and API tests; update OpenAPI files
./dev.sh test unit       # Unit tests
./dev.sh test api        # API tests
./dev.sh test ui         # Playwright UI tests
./dev.sh test coverage   # Unit/API coverage
./dev.sh test report     # Unit/API/UI tests and Allure report
./dev.sh test alerts     # Prometheus alert-rule tests
./dev.sh clean           # Remove named generated outputs
```

Individual suites do not require SonarQube; `core`, `unit`, `api`, `ui`,
`coverage`, and `report` run `check` first. Coverage is saved at
`artifacts/coverage/lcov.info`; the report command prints the Allure report
path. `clean` removes `dist/`, coverage, Playwright results, and Allure runs,
but preserves integration and performance reports, Sonar logs, Docker images,
and volumes.

### SonarQube setup

Configure the local project and save its analysis token in
`~/.config/js-calc/sonar-token` with owner-only permissions (`chmod 600`), or
set `SONAR_TOKEN`. The environment variable takes precedence; no prompt is
used. The workflow starts SonarQube if needed and waits up to four minutes.

```bash
./dev.sh sonar start
./dev.sh logs sonar
./dev.sh sonar         # Run analysis and enforce the quality gate
./dev.sh sonar stop    # Preserve SonarQube data
```

See [SonarQube setup](docs/testing.md#local-sonarqube) for project creation,
resource requirements, and troubleshooting.

## Logs and API

```bash
./dev.sh logs              # Follow new development API logs
./dev.sh logs ui           # UI logs
./dev.sh logs all          # API and UI logs
./dev.sh logs observe-api  # Experimental API logs
./dev.sh logs alerts       # Alert notifications
./dev.sh logs sonar        # SonarQube logs
```

Request logs appear when requests complete and include a UTC timestamp. For
example:

```bash
curl -X POST http://localhost:3000/api/calculate \
  -H 'Content-Type: application/json' \
  -d '{"operation":"add","left":2,"right":3}'
```

The [OpenAPI document](http://localhost:3000/openapi.json) is also stored in
[`schema/`](schema/). `./dev.sh unit`, `test core`, and the chained workflows
update it after unit and API tests pass. See the [API specification](docs/spec.md#api-contract).

## Performance and monitoring

`./dev.sh perftest` uses a temporary API and saves a k6 JSON summary. It checks
response correctness, HTTP failures, and p90/p95/p99 latency. To build the API
and run only that performance stage, use `./dev.sh perf check`. To run the
separate experiment with persistent local dashboards:

```bash
./dev.sh test perf  # Run k6 and start Prometheus and Grafana
./dev.sh perf stop  # Stop monitoring; preserve its data
```

View the [performance dashboard](http://localhost:13001/d/calculator-performance)
or [Prometheus](http://localhost:19090). This experiment uses its own temporary
API, not the development API. See [performance testing](docs/testing.md#performance-baselines).

For the separate API monitoring and alerting experiment:

```bash
./dev.sh observe start
./dev.sh observe logs
./dev.sh observe api stop   # Trigger the sample alert
./dev.sh observe api start  # Restore the monitored API
./dev.sh observe stop       # Stop the stack; preserve data
```

Open its [dashboard](http://localhost:13003/d/calculator-observability),
[Prometheus](http://localhost:19091), or [Alertmanager](http://localhost:19093).
It monitors its own API on port `13002`, not the development or performance
API. See the [monitoring guide](docs/monitoring.md).

## CI and project documentation

`./dev.sh ci` runs a fail-fast local approximation of CI: checks, unit/API/UI
report, coverage, and UI build. GitHub Actions also builds the API image and
runs k6 in a separate job, uploading available reports and summarizing results
on same-repository PRs. It does not run SonarQube or alert-rule tests.
Its checks have independent conditions, unlike the local fail-fast sequence.
See the [CI workflow](.github/workflows/ci.yml) and
[testing guide](docs/testing.md#github-actions).

