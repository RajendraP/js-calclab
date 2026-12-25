---
context_id: calculator-testing
title: Calculator Testing
applies_to: [calculator, testing, performance, ui]
summary: Implemented testing, coverage, SonarQube, and performance workflows.
status: implemented
updated_on: 2026-12-24
---

# Testing

The calculation unit, API functional, UI, and performance tests are
implemented.

## Commands

With Docker and Docker Compose installed, run these from the project root.
The image installs locked npm dependencies and the Chromium browser; Node.js,
npm, and Playwright do not need to be installed on the host.

| Command | Purpose |
| --- | --- |
| `./dev.sh clean` | Remove named generated outputs; preserve Docker images and volumes |
| `./dev.sh assemble` | Build the Docker development environment |
| `./dev.sh check` | Assemble, then lint, type-check JavaScript, and validate formatting |
| `./dev.sh test core` | Run unit and API tests, then update the OpenAPI files |
| `./dev.sh test unit` | Run prerequisites and unit tests |
| `./dev.sh test api` | Run prerequisites and API functional tests |
| `./dev.sh test ui` | Run prerequisites and Playwright tests |
| `./dev.sh test coverage` | Run unit and API tests with V8 coverage |
| `./dev.sh test report` | Run unit, API, and UI tests and generate an Allure report |
| `./dev.sh test perf` | Run the isolated k6 test and start local monitoring |
| `./dev.sh perf stop` | Stop local performance monitoring, preserving its data |
| `./dev.sh observe start` | Start the separate local API monitoring experiment |
| `./dev.sh observe stop` | Stop the experiment, preserving its data |
| `./dev.sh test` | Run prerequisites and all three suites |
| `./dev.sh analyze` | Run tests and coverage, then submit and wait for SonarQube analysis |
| `./dev.sh build` | Run analysis, build the UI and production API image, and smoke-test the image |
| `./dev.sh push` | Publishing placeholder; fails immediately until configured |

`clean` is optional and is never run implicitly. Analysis and the full build
require the local SonarQube server and an analysis token.
Source and test directories are mounted read-only, and Playwright artifacts are
saved under `artifacts/`. On Linux, container-generated files may be owned by
root.

## Test strategy

| Layer | Tool and location | What to check |
| --- | --- | --- |
| Unit | Vitest, `tests/unit/` | Operations, input validation, division by zero, and non-finite results |
| API functional | Supertest, `tests/api/` | HTTP status and JSON bodies for valid and invalid requests, including malformed JSON |
| API documentation | API tests, `tests/api/` | OpenAPI validity and contract consistency, and Swagger UI availability |
| UI | Playwright, `tests/ui/` | Calculations, errors, keyboard use, and accessible labels |
| Performance | k6, `tests/performance/` | API response correctness, error rate, and latency under controlled load |

Run `./dev.sh test api` to validate the OpenAPI document, compare its schemas
with representative API responses, check that `schema/openapi.json` and
`schema/openapi.yaml` match the served document, and check that Swagger UI and
its assets are served. `./dev.sh test core` and `./dev.sh test` first generate
temporary copies for the API tests, then update the project files only after
the unit and API suites pass. Individual suites do not update the files; an
individual API test detects outdated files. To inspect the
endpoints manually, start `./dev.sh run`, open
`http://localhost:3000/api-docs/`, or fetch the document with
`curl http://localhost:3000/openapi.json`. The API tests use an ephemeral
server and do not require the application services to be running.

Playwright starts its own API and UI servers on ports 4174–4176. It tests the
development proxy and a production build under a GitHub Pages-style path with
a cross-origin API. These ports must be free; the generated test build and
browser artifacts are stored under `artifacts/`.

## Allure test report

Run `./dev.sh test report` to run the unit, API, and UI suites and generate a
combined, self-contained HTML report. The command prints the path to its
`index.html`; open that file in a browser. Each run gets a separate directory
under `artifacts/allure-runs/`, so previous results are not mixed into the new
report. The directories persist until removed or `./dev.sh clean` is run.

The report uses Vitest's JUnit output and the Allure Playwright adapter.
Screenshots and traces are retained for failed UI tests. It attempts to run
all three suites and generate a report even if a suite fails, but exits
unsuccessfully if any suite or report generation fails. If the prerequisites
fail, the suites and report are not run. Individual test commands and
`./dev.sh test` do not generate this report.

Reports and traces may contain test data; review them before sharing. Allure
shows test results, not the separate Vitest coverage report described below.
History across runs is not configured.

## GitHub Actions

The CI job runs on every pull request, pushes to the default branch, and manual
dispatch. Pushes to other branches create a skipped job; their pull requests
still run the checks. CI installs Node.js 24 and locked dependencies, checks
code quality, runs all three test suites, collects unit/API coverage, and
builds the UI. The UI build is a check, not a deployment. Performance tests,
the monitoring experiment, and local SonarQube are not part of this workflow.

To check the experimental alert's firing delay and recovery with Prometheus's
rule tester, run from the project root:

```bash
docker run --rm --entrypoint promtool \
  -v "$PWD/monitoring/observe:/etc/prometheus:ro" \
  prom/prometheus:v3.5.0 test rules /etc/prometheus/alerts.test.yml
```

On a pull request, open **Checks → Checks and tests** for the step results and
logs, per-suite test counts, and failure details. Vitest and Playwright also
produce annotations when a failure has a source location. For same-repository
pull requests, a separate job posts or updates a summary comment; forked pull
requests use the Checks summary without requiring write permissions.

The summary links to a downloadable `test-results-<attempt>` artifact when
results are available, even if a test fails. Extract the artifact and open
`allure-runs/<run>/report/index.html` for the combined Allure report. The
artifact also contains coverage and any Playwright failure artifacts; it
expires after seven days. Reports, comments, and traces may contain test data;
do not include secrets in test names or failure messages.

After creating a public GitHub repository and pushing the workflow:

1. Run the workflow once so its **Checks and tests** status is available.
2. In **Settings → Rules → Rulesets**, create an enforced branch ruleset
   targeting the default branch.
3. Require a pull request before merging and require **Checks and tests** to
   pass. Do not configure bypass actors; block force pushes and deletion.
4. For a solo repository, set required approvals to zero. GitHub does not allow
   authors to approve their own pull requests.

The ruleset is a GitHub repository setting, not something the workflow can
enforce by itself. Verify a pull request and a direct push after configuring it.
GitHub Free supports branch rulesets for public repositories. A previous PR
workflow run succeeded on GitHub; verify the ruleset and the new summary and
comment behavior after pushing these changes.

### Future performance testing in CI

Revisit ephemeral performance deployments when implementing CI. A disposable
runner loses its containers and Prometheus data after the job; retain useful
results as CI artifacts before teardown. Artifact export is not implemented.
Self-hosted runners need explicit cleanup and isolation: the current
performance stack leaves monitoring and its volume behind and uses fixed
ports, so concurrent jobs on the same Docker daemon are not yet safe.

## Playwright MCP

Playwright MCP helps an assistant explore the running UI and author tests; it
does not replace Playwright Test. Configure it using `/mcp add` in Copilot
CLI and the [upstream instructions](https://github.com/microsoft/playwright-mcp#copilot).
The upstream project also provides a Docker image for MCP, so its standard
`npx` setup is not required on the host.
Inspect the UI's accessible structure, exercise success and error flows, and
write reviewed tests using roles and labels where possible.
Run the committed tests locally and in CI without requiring MCP.

## Coverage and SonarQube

Run `./dev.sh test coverage` to run the unit and API suites together with
Vitest's V8 provider. The command prints a summary and writes the LCOV report
to `artifacts/coverage/lcov.info`, which persists after the container exits
but is not committed. The report includes all JavaScript under `src/`,
including untested files, and excludes tests and generated output. If API
annotations changed, run `./dev.sh test core` first to update the OpenAPI
files. Vitest does not enforce a coverage threshold; coverage measures
execution, not test quality. The SonarQube quality gate is separate.

Playwright browser tests do not automatically contribute to Vitest coverage.
The browser UI is therefore reported as uncovered even when its Playwright
tests pass. Adding browser coverage instrumentation is a separate decision.

The initial baseline, measured on 2026-12-24 with Node 24.24.0 and Vitest
5.1.2 in the Docker development image, is 56.25% statements, 51.72% branches,
75% functions, and 56.88% lines across `src/`. This is a snapshot of the
working tree, not a threshold. It includes the browser UI and server entry
point as uncovered by these suites.

### Local SonarQube

The local server uses SonarQube Community Build's embedded database, intended
only for evaluation. Docker needs several GB of available memory (allocate at
least 6 GB to Docker Desktop), disk space for the images and data, and a free
localhost port 19000. Startup can take several minutes. On Linux, SonarQube's
Elasticsearch may require increasing `vm.max_map_count`; consult the
[SonarQube Docker prerequisites](https://docs.sonarsource.com/sonarqube-server/server-installation/from-docker-image/installing-the-docker-image).
The pinned scanner image is amd64 and requires Docker's x86 emulation on
Apple Silicon. Use the native arm64 SonarQube server image on Apple Silicon;
if `DOCKER_DEFAULT_PLATFORM` is set to `linux/amd64`, start the server with
`DOCKER_DEFAULT_PLATFORM=linux/arm64 docker compose --profile sonar up -d sonarqube`.
Elasticsearch can refuse to allocate indexes if Docker's disk is above its
disk watermark; free space or expand Docker's disk before retrying.

1. Start the server with `docker compose --profile sonar up -d sonarqube`.
   Follow startup with `docker compose logs -f sonarqube` and wait for it to
   become operational.
2. Open <http://localhost:19000>, sign in with the initial `admin` / `admin`
   credentials, and change the password when prompted. Create a local project
   with key `JSCalc`, then create a project analysis token with permission to
   analyze it. The server is bound to localhost; do not expose it publicly.
3. Run `./dev.sh analyze` or `./dev.sh build`. They use a nonempty
   `SONAR_TOKEN` environment variable if set; otherwise they read the token
   from `~/.config/js-calc/sonar-token`, or prompt without echo in an
   interactive terminal if the file is absent. The file should contain only
   the token and have owner-only permissions (`chmod 600`).

   Without a token or an interactive terminal, the command fails instead of
   prompting. Do not put tokens in tracked files or command history.

`analyze` runs the standard checks and all test suites, regenerates the LCOV
report, and runs a containerized scanner. The scanner reads the source and
coverage at matching paths and waits for the server's quality gate; a failed
scan or gate fails the command and therefore also blocks `./dev.sh build`.
Each scanner run saves its output to `artifacts/sonar/` and displays it after
the scanner exits, including when the scan or quality gate fails. These logs
are retained by `./dev.sh clean`, may contain sensitive information, and must
not be committed or shared blindly.
Open the `JSCalc` project in the SonarQube UI to inspect issues, coverage,
and the quality gate. SonarQube and Vitest can report different aggregate
coverage because their metrics and executable-line definitions differ. The
LCOV report excludes Playwright browser execution as noted above.

Stop the server with `docker compose --profile sonar stop sonarqube`. Its data,
extensions, and logs persist in named Docker volumes; `./dev.sh clean` does
not remove them. Treat tokens as passwords, revoke them in SonarQube if
exposed, and never commit them. CI integration is a later decision and
requires a server reachable by the runner.

On 2026-12-24, after increasing Docker's disk size, a local analysis imported
the LCOV report and appeared in SonarQube. An initial run failed its quality
gate. A subsequent run passed and reported 54.4% overall coverage, three
existing issues, and no security hotspots. The gate evaluates new code, so a
passing result does not mean there are no existing findings to review.

## Performance baselines

An initial learning baseline was measured on 2026-12-24 using k6 1.3.0 and
the production API image with Node.js 24.24.0. The host was a Mac14,6 with
12 CPUs and 32 GiB RAM; Docker had 12 CPUs and approximately 7.7 GiB RAM.
The API image ID began `bcd5ea5edae2` (no Git revision was available).

With five virtual users for 30 seconds, a 100 ms pause between requests, and
an addition request to the temporary local API, the run completed 1,440
requests at 47.86 requests/second with 0% HTTP failures. Request duration was
2.52 ms median, 5.65 ms p95, and 11.38 ms p99. This is a local snapshot, not
a capacity target; the pause limits the request rate. Correct responses and
zero HTTP failures are required, but no latency threshold is enforced.

`./dev.sh test perf` runs against a temporary local API and sends k6 metrics
to Prometheus using experimental remote write. View them in
[Grafana](http://localhost:13001/d/calculator-performance) or
[Prometheus](http://localhost:19090). Monitoring remains running after the
test; `./dev.sh perf stop` stops it without deleting the Prometheus volume.
Prometheus retains data for seven days. These are test metrics, not production
application monitoring.
