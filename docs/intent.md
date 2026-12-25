---
context_id: calculator-intent
title: Calculator Intent
applies_to: [calculator, planning]
summary: Goals, scope, constraints, and success criteria for the calculator.
status: approved
approved_on: 2026-12-24
---

# Intent: JavaScript Calculator

## Problem and outcome

Build a small calculator as a practical way to learn the JavaScript ecosystem
and an AI-assisted software development lifecycle. The project should show
how an accessible browser UI, an API, automated tests, CI, and deployment fit
together.

## Users

- Learners developing, testing, and operating the project.
- People using the calculator in a browser.

## Scope

- Add, subtract, multiply, and divide two numbers through the UI and API.
- Validate inputs and show understandable errors.
- Use OpenAPI and Swagger UI to discover, try, and obtain a machine-readable
  description of the API.
- Cover the application with unit, API functional, and UI tests.
- Measure code coverage and explore local SonarQube analysis.
- Explore performance testing with k6 and local Prometheus and Grafana
  dashboards.
- Use GitHub Actions for CI, host the UI on GitHub Pages, and document
  deployment and rollback for a separately hosted API.
- Use Playwright MCP to help explore the UI and author browser tests.

## Constraints

- Use JavaScript, Node.js 24, Express, vanilla JavaScript, and Vite.
- Run local development and tests with Docker Compose rather than requiring
  Node.js or npm on the host.
- Keep the initial project simple and suitable for learning.
- AI can assist, but a human reviews decisions and approves production releases.
- Do not run load tests against production without authorization.

## Success

Users can perform the four operations and understand errors. A learner can run
the application and its tests locally, follow CI results, explore performance
metrics, access API documentation that matches the implementation, and
understand the proposed deployment process from the documentation.

## Out of scope

User accounts, persistent calculation history, advanced mathematical
operations, and autonomous production deployment.

## Open questions

- Which hosting provider and production environment should host the API?
- What performance baseline and thresholds are appropriate for the chosen
  test environment?
- What coverage threshold is appropriate once the first tests provide a
  baseline?
