---
context_id: calculator-testing
title: Calculator Testing
applies_to: [calculator, testing, performance, ui]
summary: Implemented testing, coverage, SonarQube, and performance workflows.
status: implemented
updated_on: 2026-12-25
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
| `./dev.sh ci` | Run a local, fail-fast approximation of CI in a disposable container |
| `./dev.sh test core` | Run unit and API tests, then update the OpenAPI files |
| `./dev.sh test unit` | Run prerequisites and unit tests |
| `./dev.sh test api` | Run prerequisites and API functional tests |
| `./dev.sh test ui` | Run prerequisites and Playwright tests |
| `./dev.sh test coverage` | Run unit and API tests with V8 coverage |
| `./dev.sh test report` | Run unit, API, and UI tests and generate an Allure report |
| `./dev.sh test perf` | Run the isolated k6 test and start local monitoring |
| `./dev.sh perf check` | Build the packaged API and run k6 without other checks or monitoring |
| `./dev.sh test alerts` | Run Prometheus alert-rule tests |
| `./dev.sh perf stop` | Stop local performance monitoring, preserving its data |
| `./dev.sh observe start` | Start the separate local API monitoring experiment |
| `./dev.sh observe stop` | Stop the experiment, preserving its data |
| `./dev.sh unit` | Run checks and unit/API coverage; update OpenAPI files |
| `./dev.sh sonar` | Run the unit stage and SonarQube analysis |
| `./dev.sh build` | Run unit checks and Sonar, build the UI and API image, and smoke-test the image; warn if Sonar fails |
| `./dev.sh test` | Build, run UI tests, and test the built application |
| `./dev.sh perftest` | Build and run k6, without the integration stage |
| `./dev.sh package` | Build once, run integration, performance, and alert-rule tests |
| `./dev.sh push` | Publishing placeholder; fails immediately until configured |

Cleaning is explicit, not part of the chains. A configured local SonarQube
project and analysis token are needed for analysis. `build`, `test`,
`perftest`, and `package` warn and continue if Sonar analysis or its quality
gate fails; all other failures stop the chain. `sonar` alone fails on analysis
or quality-gate errors. The integration and
performance stages use the same immutable packaged API image and clean up their
uniquely named temporary deployments even on failure. The built UI is served
with a local Vite preview proxy for integration tests. JUnit reports persist in
`artifacts/integration/`, and k6 JSON summaries persist in
`artifacts/performance/`; `./dev.sh clean` preserves both. SonarQube remains
running until stopped.
The image is tagged before the tests run; a failed test can leave the tag
behind, so consider its tests passed only after `package` succeeds. Package
success does not guarantee a passed Sonar quality gate. Individual
test selectors run independently of SonarQube; most still run `check` first.
Invoking chained commands separately reruns their prerequisites.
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
| Packaged integration | Playwright, `tests/integration/` | Built UI and API image communicate over the temporary deployment network |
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
builds the UI. A separate **Performance tests** job builds the packaged API
and runs k6 in an isolated deployment. The UI build is a check, not a
deployment. The monitoring experiment and local SonarQube are not part of
this workflow.

To check the experimental alert's firing delay and recovery with Prometheus's
rule tester, run from the project root:

```bash
./dev.sh test alerts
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

The performance job uploads its k6 summary as `performance-results-<attempt>`
for seven days, including when a threshold fails. Its job summary and the
same-repository PR comment show the measured latencies, HTTP failure rate,
and result. Forked PRs can use the job summary without write permissions.

For the proposed agent-assisted repair workflow, see the
[self-healing CI plan](self-healing-ci.md). It is not implemented.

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
To block merging on performance failures, also require **Performance tests**
in the ruleset.
GitHub Free supports branch rulesets for public repositories. A previous PR
workflow run succeeded on GitHub; verify the ruleset and the new summary and
comment behavior after pushing these changes.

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
Apple Silicon. The launcher selects the Docker daemon's native architecture
for the SonarQube server, even when `DOCKER_DEFAULT_PLATFORM` is set.
Elasticsearch can refuse to allocate indexes if Docker's disk is above its
disk watermark; free space or expand Docker's disk before retrying.

1. Start the server with `./dev.sh sonar start`.
   Follow startup with `./dev.sh logs sonar` and wait for it to
   become operational.
2. Open <http://localhost:19000>, sign in with the initial `admin` / `admin`
   credentials, and change the password when prompted. Create a local project
   with key `JSCalc`, then create a project analysis token with permission to
   analyze it. The server is bound to localhost; do not expose it publicly.
3. Run `./dev.sh sonar`, `./dev.sh test`, or `./dev.sh package`. They use a
   nonempty `SONAR_TOKEN` environment variable if set; otherwise they read
   `~/.config/js-calc/sonar-token`. The file should contain only the token and
   have owner-only permissions (`chmod 600`). Missing or empty tokens fail
   `sonar` immediately; chained workflows report the failure and continue.
   The commands never prompt. Do not put tokens in tracked files or command
   history.

The Sonar stage starts the server if needed, waits up to four minutes for it
to become operational, regenerates the LCOV report, and runs a containerized
scanner. The scanner reads the source and
coverage at matching paths and waits for the server's quality gate. A failed
scan or gate fails `./dev.sh sonar`, but is non-blocking in the build, test,
performance, and package chains. Checks and unit/API coverage run before
analysis and remain blocking.
Each scanner run saves its output to `artifacts/sonar/` and displays it after
the scanner exits, including when the scan or quality gate fails. These logs
are retained by `./dev.sh clean`, may contain sensitive information, and must
not be committed or shared blindly.
Open the `JSCalc` project in the SonarQube UI to inspect issues, coverage,
and the quality gate. SonarQube and Vitest can report different aggregate
coverage because their metrics and executable-line definitions differ. The
LCOV report excludes Playwright browser execution as noted above.

Stop the server with `./dev.sh sonar stop`. Its data,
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
zero HTTP failures are required. The learning thresholds are p90 under 15 ms,
p95 under 25 ms, and p99 under 35 ms. These are maximum request durations,
not production service objectives. Shared CI runners may vary; adjust the
limits after observing CI results rather than treating this local run as a CI
baseline. A failed threshold fails k6 and the performance job.

`./dev.sh perftest` runs k6 against the built API and saves a JSON summary.
It cleans up its temporary API and network without starting monitoring.
`./dev.sh test perf` is a separate experiment that runs against a temporary
local API and sends k6 metrics
to Prometheus using experimental remote write. View them in
[Grafana](http://localhost:13001/d/calculator-performance) or
[Prometheus](http://localhost:19090). Monitoring remains running after the
test; `./dev.sh perf stop` stops it without deleting the Prometheus volume.
Prometheus retains data for seven days. These are test metrics, not production
application monitoring.
