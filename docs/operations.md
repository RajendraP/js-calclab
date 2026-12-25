---
context_id: calculator-operations
title: Calculator Operations
applies_to: [calculator, operations, monitoring, incidents]
summary: Local operations, troubleshooting, and future production runbook practices.
status: draft
updated_on: 2026-12-24
---

# Operations

Production hosting and monitoring have not been selected or configured. The
production guidance below is not an active runbook. Add verified
provider-specific steps, links, owners, and alert thresholds before release.

## Monitoring

Monitor UI availability and API availability, error rate, and response
latency once suitable production telemetry is chosen. Establish a baseline
before setting alert thresholds, and identify who receives alerts. Avoid
logging secrets or unnecessary request data.

The local k6, Prometheus, and Grafana setup visualizes load-test
metrics. It does not by itself monitor the deployed application.

For local development, `./dev.sh run` follows the API and UI logs. To follow
the API logs separately, run `./dev.sh logs` from the project directory.
Run `./dev.sh restart` to reload API source changes. The
API logs completed requests as JSON with an ISO 8601 UTC completion timestamp,
method, path, status, and duration in milliseconds; request bodies and query
strings are not included. Do not put secrets in URL paths. Unexpected errors
are reported to stderr by Express and can include error details.

## Local monitoring experiment

Run `./dev.sh observe start` to build and start a separate API, Prometheus,
Grafana, Alertmanager, and a local webhook receiver. The experiment is
independent of the normal API and the k6 monitoring stack; it does not monitor
`./dev.sh run` or a production service. Ports must be free, and Docker must
have enough resources for the additional containers.

- API and metrics: <http://localhost:13002/metrics>
- [Grafana dashboard](http://localhost:13003/d/calculator-observability)
- [Prometheus](http://localhost:19091) and [Alertmanager](http://localhost:19093)

The ports are bound to localhost. Grafana permits anonymous read-only access;
this is for local learning, not a production security configuration. Metrics
are disabled by default on the API and enabled only when
`METRICS_ENABLED=true`. Request metrics use bounded method and route labels,
status codes, and duration histograms, without arbitrary paths or request data.

Generate traffic against the experimental API, then allow a few scrapes for
rates and latency to appear:

```bash
curl -X POST http://localhost:13002/api/calculate \
  -H 'Content-Type: application/json' \
  -d '{"operation":"add","left":2,"right":3}'
```

To try an alert, follow the receiver logs with `./dev.sh observe logs` in a
separate terminal. Run `./dev.sh observe api stop`; after the API has been
down for 30 seconds, Prometheus fires `CalculatorApiDown` and Alertmanager
sends a firing notification to the local receiver. Run
`./dev.sh observe api start` to recover and observe the resolved notification.
Scrape and notification intervals add a short delay. Ctrl+C stops following
the logs, not the services. This sample alert is not a production SLO or an
external notification.

Run `./dev.sh observe stop` to stop only this stack. Prometheus and
Alertmanager data remain in separate named volumes; Prometheus retains data
for seven days. The configuration and example rule tests are under
`monitoring/observe/`. See the [local monitoring guide](monitoring.md) for
configuration details and troubleshooting.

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
