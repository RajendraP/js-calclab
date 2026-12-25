---
context_id: calculator-local-monitoring
title: Local API Monitoring
applies_to: [calculator, monitoring, prometheus, grafana, alertmanager]
summary: Configuration and usage of the isolated local API monitoring experiment.
status: implemented
updated_on: 2026-12-24
---

# Local API monitoring

This Docker Compose experiment monitors a **separate API instance**, not the
API started by `./dev.sh run`. It is also independent of the k6 performance
monitoring stack. It is intended for learning, not production monitoring.

## How it works

```text
Requests -> experimental API -> /metrics <- Prometheus <- Grafana
                                                |
                                                v
                                          Alertmanager -> local receiver logs
```

The API exposes request metrics; Prometheus periodically scrapes and stores
them, evaluates alert rules, and sends firing and resolved alerts to
Alertmanager. Grafana queries Prometheus for the dashboard. Alertmanager sends
notifications to a local webhook receiver that logs their status and alert
name; it does not send email or other external notifications.

## Start and generate traffic

From the project directory, with Docker and Compose running:

```bash
./dev.sh observe start
```

| Service | Local address |
| --- | --- |
| Experimental API metrics | <http://localhost:13002/metrics> |
| Grafana dashboard | <http://localhost:13003/d/calculator-observability> |
| Prometheus | <http://localhost:19091> |
| Alertmanager | <http://localhost:19093> |

Send requests to the experimental API, not port 3000:

```bash
for i in $(seq 1 30); do
  curl -sS -X POST http://localhost:13002/api/calculate \
    -H 'Content-Type: application/json' \
    -d '{"operation":"add","left":2,"right":3}' > /dev/null
  sleep 1
done
```

To produce an error response for the status graph:

```bash
curl -sS -X POST http://localhost:13002/api/calculate \
  -H 'Content-Type: application/json' \
  -d '{"operation":"divide","left":2,"right":0}'
```

The dashboard refreshes every five seconds. Rate and latency graphs need
multiple Prometheus scrapes and traffic, so allow a little time for data to
appear. The status panel includes successful and error responses; a 400 is an
expected result of the division-by-zero example.

## Configuration

The `observe` profile in [`compose.yaml`](../compose.yaml) defines the
services. `./dev.sh observe start` builds the API and starts the profile as a
separate Compose project; `./dev.sh observe stop` stops it without affecting
the development or k6 stacks.

| File | Purpose |
| --- | --- |
| [`src/api/metrics.js`](../src/api/metrics.js) | Defines the request counter and duration histogram. |
| [`monitoring/observe/prometheus.yml`](../monitoring/observe/prometheus.yml) | Sets scrape and evaluation intervals, the API target, rule file, and Alertmanager target. |
| [`monitoring/observe/alerts.yml`](../monitoring/observe/alerts.yml) | Defines the sample API availability alert. |
| [`monitoring/observe/alertmanager.yml`](../monitoring/observe/alertmanager.yml) | Routes notifications to the local webhook receiver. |
| [`monitoring/observe/alert-receiver.mjs`](../monitoring/observe/alert-receiver.mjs) | Receives notifications and logs alert names and statuses. |
| [`monitoring/observe/grafana/provisioning/`](../monitoring/observe/grafana/provisioning/) | Provisions the Prometheus datasource and dashboard provider. |
| [`monitoring/observe/grafana/dashboards/calculator-observability.json`](../monitoring/observe/grafana/dashboards/calculator-observability.json) | Defines the dashboard panels and PromQL queries. |

The experimental API sets `METRICS_ENABLED=true`; `/metrics` is disabled by
default elsewhere. It exports `calculator_http_requests_total` and
`calculator_http_request_duration_seconds` histogram series for completed
requests. Labels identify the HTTP method, normalized calculator route or
`other`, and status code. Arbitrary paths and request bodies are not metric
labels, and metrics scrapes are not counted as application requests.

Prometheus scrapes `observe-api:3000` and evaluates rules every five seconds.
It retains data for seven days in a named volume. Grafana connects to
`http://observe-prometheus:9090` on the Compose network and displays API
availability, request rate, responses by status, and p95 request latency.
Rate and latency queries use a five-minute window.

After changing configuration or API source, restart the experiment to load the
changes and rebuild the API image:

```bash
./dev.sh observe stop
./dev.sh observe start
```

## Try an alert

In one terminal, follow notifications:

```bash
./dev.sh observe logs
```

In another terminal, stop only the experimental API:

```bash
./dev.sh observe api stop
```

The `CalculatorApiDown` rule fires when Prometheus observes the API as down
for 30 seconds. Alertmanager forwards the notification to the local receiver;
the scrape, evaluation, and notification intervals add a short delay. View
the alert in Prometheus or Alertmanager and look for `"status":"firing"` in
the receiver logs. The rule depends on Prometheus observing the target: it
cannot alert if Prometheus itself is down.

Restart the API:

```bash
./dev.sh observe api start
```

After a successful scrape, look for `"status":"resolved"` in the logs.
Ctrl+C stops following logs without stopping the stack. The alert is a learning
example, not a production availability objective. Rule-test instructions are
in the [testing guide](testing.md#github-actions).

## Stop and troubleshoot

```bash
./dev.sh observe stop
```

Prometheus and Alertmanager data remain in separate named volumes. The exposed
ports bind to localhost, and Grafana allows anonymous read-only access. Do not
expose this configuration publicly or treat it as production security.

If a graph is empty, confirm the stack is running, check
<http://localhost:13002/metrics> and the Prometheus **Targets** page, generate
traffic on port 13002, and allow multiple scrapes. Check Grafana's selected
time range if older data is not visible. Startup also requires free local
ports and sufficient Docker resources.
