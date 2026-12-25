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
  - `./dev.sh test core` runs unit and API tests and updates OpenAPI files
    after both pass.
  - `./dev.sh test unit` and `./dev.sh test api` run individual suites.
  - `./dev.sh test ui` runs Playwright; `./dev.sh test` runs all suites.
  - `./dev.sh test coverage` runs unit and API tests with V8 coverage and
    saves `artifacts/coverage/lcov.info`.
  - `./dev.sh test report` runs all three test suites and generates a
    self-contained Allure report under `artifacts/allure-runs/`.
  - `./dev.sh analyze` runs all tests and coverage, then scans against the
    configured local SonarQube server using `SONAR_TOKEN`, a local token
    file, or an interactive prompt.
- See `docs/testing.md` for local SonarQube setup. Image publishing is not
  configured and must fail explicitly.
