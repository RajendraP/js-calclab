#!/bin/sh
set -eu

cd "$(dirname "$0")"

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
    all|core)
      docker compose run --rm --no-deps dev npm run test:unit
      docker compose run --rm --no-deps dev sh -c 'npm run openapi:generate && npm run test:api'
      docker compose run --rm --no-deps -v "$PWD/schema:/workspace/schema" dev npm run openapi:generate
      if [ "$1" = all ]; then
        docker compose run --rm --no-deps dev npm run test:ui
      fi
      ;;
    unit|api|ui|coverage|report) docker compose run --rm --no-deps dev npm run "test:$1" ;;
  esac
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

prompt_sonar_token() (
  tty_state=$(stty -g) || exit 1
  trap 'stty "$tty_state"' 0
  trap 'exit 130' INT
  trap 'exit 143' TERM
  stty -echo || exit 1
  IFS= read -r token || exit 1
  printf '%s' "$token"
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
  elif [ -t 0 ]; then
    printf 'SonarQube token: ' >&2
    if ! SONAR_TOKEN=$(prompt_sonar_token); then
      printf '\nFailed to read SonarQube token from terminal.\n' >&2
      return 1
    fi
    printf '\n' >&2
  else
    printf '%s\n' 'Set SONAR_TOKEN or save a token in ~/.config/js-calc/sonar-token.' >&2
    return 1
  fi

  if [ -z "$SONAR_TOKEN" ]; then
    printf '%s\n' 'SonarQube token is empty.' >&2
    return 1
  fi
  export SONAR_TOKEN
}

analyze() {
  load_sonar_token
  test_suite all
  docker compose run --rm --no-deps dev npm run test:coverage
  if [ ! -s artifacts/coverage/lcov.info ]; then
    printf '%s\n' 'Coverage report artifacts/coverage/lcov.info is missing or empty.' >&2
    return 1
  fi
  (
    umask 077
    mkdir -p artifacts/sonar
    log_file="artifacts/sonar/scan-$(date -u '+%Y%m%dT%H%M%SZ')-$$.log"
    status=0
    docker compose --profile sonar run --rm --no-deps -e SONAR_TOKEN sonar-scanner > "$log_file" 2>&1 || status=$?
    cat "$log_file"
    printf 'SonarQube scanner log: %s\n' "$log_file"
    exit "$status"
  )
}

build() {
  analyze
  docker compose run --rm --no-deps dev npm run build
  docker build -t js-calc-api:local .
  docker run --rm js-calc-api:local node --input-type=module -e '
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

command=${1:-run}
if [ "$#" -gt 0 ]; then
  shift
fi

case "$command" in
  help|-h|--help)
    printf '%s\n' \
      'Usage: ./dev.sh [run|clean|assemble|check|test|analyze|build|push|perf stop|observe]' \
      '  test accepts core, unit, api, ui, coverage, report, or perf; without an option it runs all standard suites.' \
      '  perf stop stops load-test monitoring; observe accepts start, stop, logs, api start, or api stop.'
    ;;
  clean)
    if [ "$#" -ne 0 ]; then
      printf '%s\n' 'Usage: ./dev.sh clean' >&2
      exit 2
    fi
    if [ -L artifacts ]; then
      printf '%s\n' 'Refusing to clean through a symlinked artifacts directory.' >&2
      exit 1
    fi
    rm -rf -- dist artifacts/coverage artifacts/test-results artifacts/allure-runs playwright-report test-results
    ;;
  assemble|check|analyze)
    if [ "$#" -ne 0 ]; then
      printf 'Usage: ./dev.sh %s\n' "$command" >&2
      exit 2
    fi
    "$command"
    ;;
  test)
    if [ "$#" -gt 1 ]; then
      printf '%s\n' 'Usage: ./dev.sh test [core|unit|api|ui|coverage|report|perf]' >&2
      exit 2
    fi
    suite=${1:-all}
    case "$suite" in
      all|core|unit|api|ui|coverage|report) test_suite "$suite" ;;
      perf) performance ;;
      *) printf '%s\n' 'Usage: ./dev.sh test [core|unit|api|ui|coverage|report|perf]' >&2; exit 2 ;;
    esac
    ;;
  perf)
    if [ "$#" -ne 1 ] || [ "$1" != stop ]; then
      printf '%s\n' 'Usage: ./dev.sh perf stop' >&2
      exit 2
    fi
    docker compose -p "$(perf_project)" --profile perf stop prometheus grafana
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
      printf '%s\n' 'Usage: ./dev.sh build' >&2
      exit 2
    fi
    build
    ;;
  push)
    printf '%s\n' 'Image publishing is not configured; nothing was pushed.' >&2
    exit 1
    ;;
  run) ;;
  *)
    printf '%s\n' 'Usage: ./dev.sh [clean|assemble|check|test|analyze|build|push|run|perf stop|observe]' >&2
    exit 2
    ;;
esac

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
