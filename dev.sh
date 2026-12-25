#!/bin/sh
set -eu

cd "$(dirname "$0")"

SONAR_FAILURE_STATUS=0

assemble() {
  docker compose config --quiet
  docker compose build dev
}

check() {
  assemble
  docker compose run --rm --no-deps dev sh -c '
    node -e "if (process.versions.node.split(\".\")[0] !== \"24\") throw new Error(\"Node.js 24 is required\")" &&
    npm ls --depth=0 &&
    npm run check
  '
}

test_suite() {
  check
  case "$1" in
    core)
      docker compose run --rm --no-deps dev npm run test:unit
      docker compose run --rm --no-deps dev sh -c 'npm run openapi:generate && npm run test:api'
      docker compose run --rm --no-deps -v "$PWD/schema:/workspace/schema" dev npm run openapi:generate
      ;;
    unit|api|ui|coverage|report) docker compose run --rm --no-deps dev npm run "test:$1" ;;
  esac
}

ci() {
  assemble
  docker compose run --rm --no-deps dev sh -c '
    npm run check &&
    npm run test:report &&
    npm run test:coverage &&
    npm run build
  '
}

alert_tests() {
  docker run --rm --entrypoint promtool \
    -v "$PWD/monitoring/observe:/etc/prometheus:ro" \
    prom/prometheus:v3.5.0 test rules /etc/prometheus/alerts.test.yml
}

perf_project() {
  printf 'js-calc-perf-%s\n' "$(printf '%s' "$PWD" | cksum | awk '{print $1}')"
}

observe_project() {
  printf 'js-calc-observe-%s\n' "$(printf '%s' "$PWD" | cksum | awk '{print $1}')"
}

performance() (
  set -eu
  check
  project=$(perf_project)
  docker compose -p "$project" --profile perf build perf-api
  docker compose -p "$project" --profile perf up -d prometheus grafana
  api_name="$project-api-$$"
  api_id=$(docker compose -p "$project" --profile perf run -d --rm --no-deps --name "$api_name" perf-api)
  cleanup() {
    status=$?
    trap - 0
    if ! docker stop "$api_id" >/dev/null; then
      printf '%s\n' 'Failed to stop the temporary performance API.' >&2
      if [ "$status" -eq 0 ]; then status=1; fi
    fi
    exit "$status"
  }
  trap cleanup 0
  trap 'exit 130' INT
  trap 'exit 143' TERM
  run_id="$(date -u '+%Y%m%dT%H%M%SZ')-$$"
  docker compose -p "$project" --profile perf run --rm --no-deps \
    -e "PERF_API_HOST=$api_name" k6 run /tests/performance/probe.js
  docker compose -p "$project" --profile perf run --rm --no-deps \
    -e "PERF_API_HOST=$api_name" k6 run -o experimental-prometheus-rw \
    --tag "run_id=$run_id" /tests/performance/calculator.js
  docker compose -p "$project" --profile perf run --rm --no-deps \
    -e PERF_PROBE=metrics -e "PERF_RUN_ID=$run_id" k6 run /tests/performance/probe.js
  printf '\nRun: %s\nGrafana: http://localhost:13001/d/calculator-performance\nPrometheus: http://localhost:19090\n' "$run_id"
  printf '%s\n' 'Monitoring remains running; stop it with ./dev.sh perf stop.'
)

load_sonar_token() {
  if [ -n "${SONAR_TOKEN:-}" ]; then
    export SONAR_TOKEN
    return
  fi

  token_file="${HOME:-}/.config/js-calc/sonar-token"
  if [ -n "${HOME:-}" ] && { [ -e "$token_file" ] || [ -L "$token_file" ]; }; then
    if [ ! -f "$token_file" ] || [ ! -r "$token_file" ]; then
      printf 'Cannot read SonarQube token file: %s\n' "$token_file" >&2
      return 1
    fi
    if ! SONAR_TOKEN=$(cat "$token_file"); then
      printf 'Failed to read SonarQube token file: %s\n' "$token_file" >&2
      return 1
    fi
  else
    printf '%s\n' 'Set SONAR_TOKEN or save a token in ~/.config/js-calc/sonar-token; interactive prompting is disabled.' >&2
    return 1
  fi

  if [ -z "$SONAR_TOKEN" ]; then
    printf '%s\n' 'SonarQube token is empty.' >&2
    return 1
  fi
  export SONAR_TOKEN
}

scan_coverage() {
  if [ ! -s artifacts/coverage/lcov.info ]; then
    printf '%s\n' 'Coverage report artifacts/coverage/lcov.info is missing or empty.' >&2
    return 1
  fi
  (
    umask 077
    mkdir -p artifacts/sonar || exit $?
    log_file="artifacts/sonar/scan-$(date -u '+%Y%m%dT%H%M%SZ')-$$.log" || exit $?
    status=0
    docker compose --profile sonar run --rm --no-deps -e SONAR_TOKEN sonar-scanner > "$log_file" 2>&1 || status=$?
    cat "$log_file" || exit $?
    printf 'SonarQube scanner log: %s\n' "$log_file" || exit $?
    exit "$status"
  )
}

clean() {
  if [ -L artifacts ]; then
    printf '%s\n' 'Refusing to clean through a symlinked artifacts directory.' >&2
    return 1
  fi
  rm -rf -- dist artifacts/coverage artifacts/test-results artifacts/allure-runs playwright-report test-results
}

unit_stage() {
  check
  docker compose run --rm --no-deps dev sh -c 'npm run openapi:generate && npm run test:coverage'
  docker compose run --rm --no-deps -v "$PWD/schema:/workspace/schema" dev npm run openapi:generate
}

start_sonar() {
  architecture=$(docker info --format '{{.Architecture}}') || return $?
  case "$architecture" in
    aarch64|arm64) DOCKER_DEFAULT_PLATFORM=linux/arm64 docker compose --profile sonar up -d sonarqube ;;
    x86_64|amd64) DOCKER_DEFAULT_PLATFORM=linux/amd64 docker compose --profile sonar up -d sonarqube ;;
    *) docker compose --profile sonar up -d sonarqube ;;
  esac
}

sonar_scan() {
  load_sonar_token || return $?
  start_sonar || return $?
  docker compose run --rm --no-deps dev node --input-type=module -e '
    const deadline = Date.now() + 240000;
    let detail = "not ready";
    console.log("Waiting for SonarQube to become operational...");
    while (Date.now() < deadline) {
      try {
        const response = await fetch("http://sonarqube:9000/api/system/status", {
          signal: AbortSignal.timeout(3000),
        });
        if (response.ok && (await response.json()).status === "UP") process.exit(0);
        detail = `HTTP ${response.status}: not ready`;
      } catch (error) {
        detail = error.message;
      }
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    console.error(`SonarQube did not become operational: ${detail}`);
    process.exit(1);
  ' || return $?
  scan_coverage
}

sonar_analysis() {
  load_sonar_token
  unit_stage
  sonar_scan
}

build_package_image() (
  set -eu
  image_dir=$(mktemp -d "${TMPDIR:-/tmp}/js-calc-image-XXXXXXXX")
  cleanup() {
    status=$?
    trap - 0
    if ! rm -f -- "$image_dir/id" || ! rmdir "$image_dir"; then
      printf '%s\n' 'Failed to remove the temporary image marker.' >&2
      if [ "$status" -eq 0 ]; then status=1; fi
    fi
    exit "$status"
  }
  trap cleanup 0
  trap 'exit 130' INT
  trap 'exit 143' TERM
  docker build -t js-calc-api:local --iidfile "$image_dir/id" . >&2
  if [ ! -s "$image_dir/id" ]; then
    printf '%s\n' 'Could not determine the packaged API image ID.' >&2
    exit 1
  fi
  cat "$image_dir/id"
)

build_candidate() {
  unit_stage
  if sonar_scan; then
    :
  else
    SONAR_FAILURE_STATUS=$?
    if [ "$SONAR_FAILURE_STATUS" -ge 128 ]; then return "$SONAR_FAILURE_STATUS"; fi
    printf 'WARNING: SonarQube failed (exit %s); continuing without a passed quality gate.\n' "$SONAR_FAILURE_STATUS" >&2
  fi
  docker compose run --rm --no-deps dev npm run build
  CALC_PACKAGE_IMAGE=$(build_package_image)
  export CALC_PACKAGE_IMAGE
  docker run --rm "$CALC_PACKAGE_IMAGE" node --input-type=module -e '
    import { once } from "node:events";
    import app from "./src/api/app.js";
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/calculate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ operation: "add", left: 2, right: 3 }),
      });
      const body = await response.json();
      if (!response.ok || body.result !== 5) throw new Error("Image smoke test failed");
    } finally {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  '
}

integration_stage() (
  set -eu
  if [ -L artifacts ]; then
    printf '%s\n' 'Refusing to write integration results through a symlinked artifacts directory.' >&2
    exit 1
  fi
  run_dir=$(mktemp -d "${TMPDIR:-/tmp}/js-calc-integration-XXXXXXXX")
  project="js-calc-it-$(basename "$run_dir" | tr '[:upper:]' '[:lower:]')"
  report_id=$(basename "$run_dir")
  cleanup() {
    status=$?
    trap - 0
    if ! docker compose -p "$project" --profile integration down --remove-orphans; then
      printf '%s\n' 'Failed to remove the temporary integration deployment.' >&2
      if [ "$status" -eq 0 ]; then status=1; fi
    fi
    if ! rmdir "$run_dir"; then
      printf '%s\n' 'Failed to remove the temporary integration marker.' >&2
      if [ "$status" -eq 0 ]; then status=1; fi
    fi
    exit "$status"
  }
  trap cleanup 0
  trap 'exit 130' INT
  trap 'exit 143' TERM
  docker compose -p "$project" --profile integration run --build --rm --no-deps dev npm run test:ui
  docker compose -p "$project" --profile integration up -d --build --wait --wait-timeout 120 integration-api integration-ui
  docker compose -p "$project" --profile integration run --build --rm --no-deps \
    -e INTEGRATION_BASE_URL=http://integration-ui:4173 \
    -e "INTEGRATION_RESULTS_DIR=/workspace/artifacts/integration/$report_id" \
    dev npx playwright test
  if [ ! -s "artifacts/integration/$report_id/results.xml" ]; then
    printf '%s\n' 'Integration report is missing or empty.' >&2
    exit 1
  fi
  printf 'Integration report: artifacts/integration/%s/results.xml\n' "$report_id"
)

performance_stage() (
  set -eu
  if [ -L artifacts ]; then
    printf '%s\n' 'Refusing to write performance results through a symlinked artifacts directory.' >&2
    exit 1
  fi
  mkdir -p artifacts/performance
  run_dir=$(mktemp -d "${TMPDIR:-/tmp}/js-calc-performance-XXXXXXXX")
  checksum=$(printf '%s' "$run_dir" | cksum | awk '{print $1}')
  project="js-calc-perf-$checksum$$"
  api_id=
  cleanup() {
    status=$?
    trap - 0
    if [ -n "$api_id" ] && ! docker stop "$api_id" >/dev/null; then
      printf '%s\n' 'Failed to stop the temporary performance API.' >&2
      if [ "$status" -eq 0 ]; then status=1; fi
    fi
    if ! docker compose -p "$project" --profile integration --profile perf down --remove-orphans; then
      printf '%s\n' 'Failed to remove the temporary performance deployment.' >&2
      if [ "$status" -eq 0 ]; then status=1; fi
    fi
    if ! rmdir "$run_dir"; then
      printf '%s\n' 'Failed to remove the temporary performance marker.' >&2
      if [ "$status" -eq 0 ]; then status=1; fi
    fi
    exit "$status"
  }
  trap cleanup 0
  trap 'exit 130' INT
  trap 'exit 143' TERM
  api_name="$project-api-$$"
  api_id=$(docker compose -p "$project" --profile integration run -d --rm --no-deps --name "$api_name" integration-api)
  docker compose -p "$project" --profile perf run --rm --no-deps \
    -e PERF_PROBE=api -e "PERF_API_HOST=$api_name" k6 run /tests/performance/probe.js
  report_id=$(basename "$run_dir")
  docker compose -p "$project" --profile perf run --rm --no-deps --user "$(id -u):$(id -g)" \
    -v "$PWD/artifacts/performance:/results" -e "PERF_API_HOST=$api_name" \
    k6 run --summary-export "/results/$report_id.json" /tests/performance/calculator.js
  if [ ! -s "artifacts/performance/$report_id.json" ]; then
    printf '%s\n' 'Performance report is missing or empty.' >&2
    exit 1
  fi
  printf 'Performance report: artifacts/performance/%s.json\n' "$report_id"
)

test_chain() {
  build_candidate
  integration_stage
}

performance_chain() {
  build_candidate
  performance_stage
}

package() {
  build_candidate
  integration_stage
  performance_stage
  alert_tests
}

command=${1:-run}
if [ "$#" -gt 0 ]; then
  shift
fi

case "$command" in
  help|-h|--help)
    printf '%s\n' \
      'Usage: ./dev.sh COMMAND [ARGUMENTS]' \
      '' \
      'Chained workflows (stop on failure except for SonarQube analysis):' \
      '  assemble            Validate Compose and build the development image with locked dependencies.' \
      '  check               Assemble, check Node and dependencies, lint, type-check, and check formatting.' \
      '  unit                Check, run unit/API coverage, and update OpenAPI files.' \
      '  sonar               Run unit and SonarQube analysis; fail if analysis or the quality gate fails.' \
      '  build               Run unit and Sonar, build the UI and API image, and smoke-test the image.' \
      '  test                Run build, UI tests, and packaged API/UI integration tests.' \
      '  perftest            Run build and k6 against the packaged API; skip integration.' \
      '  package             Run build once, integration, k6, and alert-rule tests.' \
      '  ci                  Assemble, run checks, unit/API/UI report, coverage, and UI build (no Sonar).' \
      '' \
      'Individual tests (core/unit/api/ui/coverage/report include check; no Sonar):' \
      '  test core           Run unit and API tests and update OpenAPI files.' \
      '  test unit           Run unit tests.' \
      '  test api            Run API tests.' \
      '  test ui             Run Playwright UI tests.' \
      '  test coverage       Run unit and API tests with coverage.' \
      '  test report         Run unit, API, and UI tests and generate an Allure report.' \
      '  test alerts         Run Prometheus alert-rule tests.' \
      '  test perf           Check, build a temporary API, run k6, and start Prometheus/Grafana.' \
      '' \
      'Application, logs, and services:' \
      '  run                 Start the development UI and API and follow logs (default command).' \
      '  stop                Stop the development UI and API.' \
      '  restart             Restart the development API.' \
      '  logs [TARGET]       Follow api (default), ui, all, observe-api, alerts, or sonar logs.' \
      '  sonar start|stop    Start or stop the local SonarQube server; preserve its data.' \
      '  perf stop           Stop the monitored k6 experiment; preserve its data.' \
      '  perf check          Build the API image and run k6 without other checks or monitoring.' \
      '  observe start|stop  Start or stop the separate local API monitoring stack.' \
      '  observe logs        Follow the monitoring alert receiver.' \
      '  observe api start|stop  Start or stop the monitored API.' \
      '  clean               Remove dist, coverage, Playwright results, and Allure runs; preserve images,' \
      '                      volumes, integration reports, k6 summaries, and Sonar logs.' \
      '  push                Fail: image publishing is not configured.' \
      '  help                Show this help (-h and --help also work).' \
      '' \
      'Chains do not clean automatically. Temporary test deployments are removed; reports are retained.' \
      'The monitored k6 experiment leaves Prometheus and Grafana running until perf stop.' \
      'Sonar requires SONAR_TOKEN or ~/.config/js-calc/sonar-token; it remains running until stopped.' \
      'Chains warn and continue if Sonar fails; ./dev.sh sonar itself fails on analysis or gate errors.' \
      'A failed test can leave the built image tag behind; only a successful package validates its tests.'
    ;;
  clean)
    if [ "$#" -ne 0 ]; then
      printf '%s\n' 'Usage: ./dev.sh clean' >&2
      exit 2
    fi
    clean
    ;;
  assemble|check|unit|ci|perftest|package)
    if [ "$#" -ne 0 ]; then
      printf 'Usage: ./dev.sh %s\n' "$command" >&2
      exit 2
    fi
    case "$command" in
      unit) unit_stage ;;
      perftest) performance_chain ;;
      *) "$command" ;;
    esac
    ;;
  test)
    if [ "$#" -gt 1 ]; then
      printf '%s\n' 'Usage: ./dev.sh test [core|unit|api|ui|coverage|report|perf|alerts]' >&2
      exit 2
    fi
    if [ "$#" -eq 0 ]; then
      test_chain
    else
      case "$1" in
        core|unit|api|ui|coverage|report) test_suite "$1" ;;
        perf) performance ;;
        alerts) alert_tests ;;
        *) printf '%s\n' 'Usage: ./dev.sh test [core|unit|api|ui|coverage|report|perf|alerts]' >&2; exit 2 ;;
      esac
    fi
    ;;
  stop|restart)
    if [ "$#" -ne 0 ]; then
      printf 'Usage: ./dev.sh %s\n' "$command" >&2
      exit 2
    fi
    if [ "$command" = stop ]; then
      docker compose stop api dev
    else
      docker compose restart api
    fi
    ;;
  logs)
    if [ "$#" -gt 1 ]; then
      printf '%s\n' 'Usage: ./dev.sh logs [api|ui|all|observe-api|alerts|sonar]' >&2
      exit 2
    fi
    case "${1:-api}" in
      api) docker compose logs --follow --tail=0 api ;;
      ui) docker compose logs --follow --tail=0 dev ;;
      all) docker compose logs --follow --tail=0 api dev ;;
      observe-api) docker compose -p "$(observe_project)" --profile observe logs --follow --tail=0 observe-api ;;
      alerts) docker compose -p "$(observe_project)" --profile observe logs --follow observe-receiver ;;
      sonar) docker compose --profile sonar logs --follow sonarqube ;;
      *) printf '%s\n' 'Usage: ./dev.sh logs [api|ui|all|observe-api|alerts|sonar]' >&2; exit 2 ;;
    esac
    ;;
  sonar)
    if [ "$#" -gt 1 ]; then
      printf '%s\n' 'Usage: ./dev.sh sonar [start|stop]' >&2
      exit 2
    fi
    if [ "$#" -eq 0 ]; then
      sonar_analysis
    else
      case "$1" in
        start) start_sonar ;;
        stop) docker compose --profile sonar stop sonarqube ;;
        *) printf '%s\n' 'Usage: ./dev.sh sonar [start|stop]' >&2; exit 2 ;;
      esac
    fi
    ;;
  perf)
    if [ "$#" -ne 1 ]; then
      printf '%s\n' 'Usage: ./dev.sh perf [check|stop]' >&2
      exit 2
    fi
    case "$1" in
      stop) docker compose -p "$(perf_project)" --profile perf stop prometheus grafana ;;
      check)
        CALC_PACKAGE_IMAGE=$(build_package_image)
        export CALC_PACKAGE_IMAGE
        performance_stage
        ;;
      *) printf '%s\n' 'Usage: ./dev.sh perf [check|stop]' >&2; exit 2 ;;
    esac
    ;;
  observe)
    project=$(observe_project)
    case "$*" in
      start)
        docker compose -p "$project" --profile observe up -d --build --wait --wait-timeout 120 \
          observe-api observe-prometheus observe-grafana observe-alertmanager observe-receiver
        printf '\nAPI: http://localhost:13002/api/calculate (POST)\n'
        printf 'Grafana: http://localhost:13003/d/calculator-observability\n'
        printf 'Prometheus: http://localhost:19091\nAlertmanager: http://localhost:19093\n'
        ;;
      stop)
        docker compose -p "$project" --profile observe stop \
          observe-api observe-prometheus observe-grafana observe-alertmanager observe-receiver
        ;;
      logs)
        docker compose -p "$project" --profile observe logs --follow observe-receiver
        ;;
      "api start")
        docker compose -p "$project" --profile observe start observe-api
        ;;
      "api stop")
        docker compose -p "$project" --profile observe stop observe-api
        ;;
      *)
        printf '%s\n' 'Usage: ./dev.sh observe [start|stop|logs|api start|api stop]' >&2
        exit 2
        ;;
    esac
    ;;
  build)
    if [ "$#" -ne 0 ]; then
      printf 'Usage: ./dev.sh %s\n' "$command" >&2
      exit 2
    fi
    build_candidate
    ;;
  push)
    printf '%s\n' 'Image publishing is not configured; nothing was pushed.' >&2
    exit 1
    ;;
  run) ;;
  *)
    printf '%s\n' 'Run ./dev.sh help for usage.' >&2
    exit 2
    ;;
esac

if [ "$SONAR_FAILURE_STATUS" -ne 0 ]; then
  printf 'WARNING: Workflow completed without a passed SonarQube quality gate (exit %s).\n' "$SONAR_FAILURE_STATUS" >&2
fi

if [ "$command" != run ]; then
  exit 0
fi

bind_address=${DEV_BIND_ADDRESS:-0.0.0.0}
DEV_BIND_ADDRESS=$bind_address
export DEV_BIND_ADDRESS

existing_dev=$(docker compose ps --status running -q dev)
existing_api=$(docker compose ps --status running -q api)

cleanup() {
  if [ -z "$existing_dev" ]; then
    docker compose stop dev
  fi
  if [ -z "$existing_api" ]; then
    docker compose stop api
  fi
}

trap cleanup 0
trap 'exit 130' INT
trap 'exit 143' TERM
docker compose up --build --wait "$@" api dev

printf '\nConnect to the app:\n'

case "$bind_address" in
  0.0.0.0)
    printf 'Local:   http://localhost:5173/\n'
    network_address=""
    case "$(uname -s)" in
      Darwin)
        interface=$(route -n get default 2>/dev/null | awk '$1 == "interface:" { print $2; exit }')
        if [ -n "$interface" ]; then
          network_address=$(ipconfig getifaddr "$interface" 2>/dev/null || true)
        fi
        ;;
      Linux)
        if command -v ip >/dev/null 2>&1; then
          network_address=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{ for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit } }')
        fi
        ;;
    esac
    if [ -n "$network_address" ]; then
      printf 'Network: http://%s:5173/\n' "$network_address"
    else
      printf '%s\n' 'Could not detect a network address; check your network settings.' >&2
    fi
    printf '%s\n' 'Docker may also display an internal container address.'
    ;;
  127.0.0.1)
    printf 'Local:   http://localhost:5173/ (network access disabled)\n'
    ;;
  *)
    printf 'Bound to: http://%s:5173/\n' "$bind_address"
    ;;
esac

printf 'API:     http://localhost:3000/api/calculate (POST)\n'
docker compose logs --follow --tail=0 api dev
