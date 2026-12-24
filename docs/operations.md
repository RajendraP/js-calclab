---
context_id: calculator-operations
title: Calculator Operations
applies_to: [calculator, operations, monitoring, incidents]
summary: Local operations, troubleshooting, and future production runbook practices.
status: draft
updated_on: 2026-12-24
---

# Operations

Production hosting and monitoring have not been selected or configured. This
guide describes the intended approach, not an active runbook. Add verified
provider-specific steps, links, owners, and alert thresholds before release.

## Monitoring

Monitor UI availability and API availability, error rate, and response
latency once suitable production telemetry is chosen. Establish a baseline
before setting alert thresholds, and identify who receives alerts. Avoid
logging secrets or unnecessary request data.

The planned local k6, Prometheus, and Grafana setup visualizes load-test
metrics. It does not by itself monitor the deployed application.

For local development, `./dev.sh run` follows the API and UI logs. To follow
the API logs separately, run `docker compose logs -f api` from the project
directory. Run `docker compose restart api` to reload API source changes. The
API logs completed requests as JSON with the method, path, status, and duration
in milliseconds; request bodies and query strings are not included. Do not put
secrets in URL paths. Unexpected errors are reported to stderr by Express and
can include error details.

## Troubleshooting

1. Identify the affected UI and API versions and check recent releases and CI
   results.
2. Determine whether the UI loads, the API responds, or the browser is
   reporting a network or CORS error. Check the configured API URL and allowed
   UI origin without exposing secrets.
3. Review available logs and metrics, record evidence, and assess impact.
4. If a release caused the issue, follow the approved rollback procedure in
   [deployment.md](deployment.md). Do not deploy or roll back production
   without the required approval.

## Incidents and follow-up

Record incidents in `docs/incidents/` when needed, including impact, timeline,
evidence, mitigation, and follow-up actions. Remove sensitive information.
Add a regression test for the issue where practical; substantial follow-up
work can start with a new intent. Automated incident response is not planned
for the initial release.
