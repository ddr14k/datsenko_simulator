#!/bin/bash
# fixpatch: Start Globo Rush game server and open in browser
cd "$(dirname "$0")" || exit 1

# Kill any existing server
bash ./stop_game.sh >/dev/null 2>&1

# Start server in background
node server.js > /dev/null 2>&1 &
echo $! > .server.pid

# Wait for server to start
sleep 2

# Open in browser (Termux)
termux-open-url "http://localhost:8080" 2>/dev/null || true

echo "Game started at http://localhost:8080"
