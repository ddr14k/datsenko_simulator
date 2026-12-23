#!/bin/bash
# Stop Globo Rush game server

cd "$(dirname "$0")" || exit 1
PID=$(cat .server.pid 2>/dev/null)
[ -n "$PID" ] && grep -qa "server.js" "/proc/$PID/cmdline" 2>/dev/null && kill "$PID"
rm -f .server.pid
echo "Game server stopped"