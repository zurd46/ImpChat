#!/bin/sh
# Starts the virtual screen, the live view and the Playwright MCP server (headed Chromium).
set -eu

Xvfb "$DISPLAY" -screen 0 "$SCREEN" -nolisten tcp >/dev/null 2>&1 &
tries=0
until xdpyinfo -display "$DISPLAY" >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -gt 50 ]; then
    echo "virtual display did not start" >&2
    exit 1
  fi
  sleep 0.2
done
fluxbox >/dev/null 2>&1 &

# Without a password the live view stays off; the browser still runs on the virtual screen.
if [ -n "${VNC_PASSWORD:-}" ]; then
  # The password goes through a private file that x11vnc deletes after reading ("rm:"),
  # so it never shows up in the process list.
  umask 077
  secret=$(mktemp)
  printf '%s\n' "$VNC_PASSWORD" >"$secret"
  x11vnc -display "$DISPLAY" -localhost -rfbport 5900 -forever -shared -quiet \
    -passwdfile "rm:$secret" >/dev/null 2>&1 &
  websockify --web /usr/share/novnc 0.0.0.0:6080 127.0.0.1:5900 >/dev/null 2>&1 &
else
  echo "VNC_PASSWORD is not set: live view disabled" >&2
fi

exec node /app/cli.js --browser=chromium --no-sandbox --isolated \
  --port=8931 --host=0.0.0.0 --allowed-hosts=playwright "$@"
