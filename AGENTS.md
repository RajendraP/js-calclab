# Project guidance

- Use the Docker Compose development environment, Node.js 24, and JavaScript
  ES modules.
- Keep calculator logic in the API; the UI calls the API.
- Follow `docs/spec.md` and `docs/plan.md` for behavior and planned work.
- Run commands from the project root:
  - `./dev.sh run` starts the UI and API. Set
    `DEV_BIND_ADDRESS=127.0.0.1` for localhost-only UI access.
  - `./dev.sh assemble` builds the development environment.
  - `./dev.sh check` runs linting, JavaScript type checking, and formatting.
  - `./dev.sh ci` runs a local CI-like sequence in a disposable container.
  - `./dev.sh logs` follows API logs; `./dev.sh help` lists other log targets.
  - `./dev.sh sonar start` and `./dev.sh sonar stop` control local SonarQube.
  - `./dev.sh test core` runs unit and API tests and updates OpenAPI files
    after both pass.
  - `./dev.sh test unit` and `./dev.sh test api` run individual suites.
  - `./dev.sh test ui` runs Playwright; `./dev.sh test` runs the build
    and integration chain.
  - `./dev.sh test coverage` runs unit and API tests with V8 coverage and
    saves `artifacts/coverage/lcov.info`.
  - `./dev.sh test report` runs all three test suites and generates a
    self-contained Allure report under `artifacts/allure-runs/`.
  - `./dev.sh test alerts` checks the local Prometheus alert rules.
  - `./dev.sh sonar` runs checks and coverage, then
    scans using `SONAR_TOKEN` or the local token file.
  - `./dev.sh build` builds the UI and API image after Sonar.
  - `./dev.sh test` runs packaged integration tests after building;
    `./dev.sh perftest` runs performance tests after building without integration.
    `./dev.sh package` runs both and alert-rule tests with one build.
    Temporary deployments are cleaned up; their reports are retained.
- Sonar analysis and quality-gate failures warn without blocking the build,
  test, perftest, and package chains. `./dev.sh sonar` fails on those errors;
  prerequisite checks and tests remain blocking in all chains.
- See `docs/testing.md` for local SonarQube setup. Image publishing is not
  configured and must fail explicitly.
