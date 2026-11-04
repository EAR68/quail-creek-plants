#!/bin/sh
# Android map soak for Quail Creek Wonder.
# Opens the map, backgrounds and foregrounds the app, asks Android to trim
# memory, kills the WebView renderer, then checks logcat for a recovery.
#
# Usage: scripts/map-soak.sh [cycles]
#
# Emulator without a GPU: the map WebView needs a software GL driver or the
# page stays on "The map couldn't load" and there is no renderer process to
# kill. Start the emulator with:
#   emulator -avd <name> -gpu swiftshader_indirect
# -gpu guest (SwiftShader GLES3) has left this map blank. -gpu host also
# works on a machine that has a GPU. There is no in-app WebGL fallback flag.

set -eu

PKG="com.ear68.quailcreekwonder"
CYCLES="${1:-3}"
PAUSE="${PAUSE:-4}"

if ! command -v adb >/dev/null 2>&1; then
  echo "adb is not on PATH" >&2
  exit 1
fi

adb get-state >/dev/null

open_map() {
  adb shell am start -a android.intent.action.VIEW -d "quailcreekplants://map" "$PKG" >/dev/null
}

foreground() {
  adb shell am start -n "$PKG/.MainActivity" >/dev/null 2>&1 || open_map
}

kill_renderer() {
  # The Chromium renderer is a sandboxed process, not the app pid.
  adb shell 'ps -A -o PID,ARGS' | awk '/sandboxed_process|webview:sandboxed/ { print $1 }' | while read -r pid; do
    [ -n "$pid" ] || continue
    echo "killing WebView renderer $pid"
    adb shell kill -9 "$pid" >/dev/null 2>&1 || true
  done
}

echo "Clearing logcat"
adb logcat -c || true

i=1
while [ "$i" -le "$CYCLES" ]; do
  echo "---- cycle $i / $CYCLES ----"
  open_map
  sleep "$PAUSE"
  echo "background"
  adb shell input keyevent KEYCODE_HOME
  sleep 2
  echo "trim-memory RUNNING_CRITICAL"
  adb shell am send-trim-memory "$PKG" RUNNING_CRITICAL || true
  sleep 2
  echo "foreground"
  foreground
  sleep "$PAUSE"
  kill_renderer
  sleep "$PAUSE"
  foreground
  sleep "$PAUSE"
  i=$((i + 1))
done

echo "---- QC.Map logcat ----"
adb logcat -d -s ReactNativeJS:V ReactNative:V | grep -E 'QC\.Map (heartbeat|reload)' || true
echo "A recovering map logs 'QC.Map reload process-gone' or 'QC.Map reload heartbeat-missed', then 'QC.Map heartbeat'."
