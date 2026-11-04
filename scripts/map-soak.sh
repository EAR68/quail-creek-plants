#!/bin/sh
# Android map soak for Quail Creek Wonder.
# Opens the map, backgrounds and foregrounds the app, asks Android to trim
# memory, and tries to kill the WebView renderer, then checks logcat.
#
# Usage: scripts/map-soak.sh [cycles]
#
# kill -9 of the sandboxed WebView renderer needs adb root. The script runs
# `adb root` and then `adb shell id`. uid=0 means root, and only then does it
# use kill -9. A user or production image refuses adb root. In that case the
# script says so and falls back to send-trim-memory RUNNING_CRITICAL and
# `am kill` (which only stops a backgrounded app, not a live renderer).
#
# Emulator without a GPU: the map WebView needs a software GL driver or the
# page stays on "The map couldn't load" and there is no renderer process to
# kill. Start the emulator with:
#   emulator -avd <name> -gpu swiftshader_indirect
# -gpu guest (SwiftShader GLES3) has left this map blank. -gpu host also
# works on a machine that has a GPU. There is no in-app WebGL fallback flag.
#
# Release builds log QC.Map reload process-gone and QC.Map reload
# heartbeat-missed. QC.Map heartbeat is dev-only, so a release soak will not
# print a heartbeat line.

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

have_root() {
  echo "Trying adb root (needed for kill -9 of the WebView renderer)"
  adb root >/dev/null 2>&1 || true
  sleep 1
  adb wait-for-device >/dev/null 2>&1 || true
  id_line=$(adb shell id 2>/dev/null || true)
  echo "adb shell id: ${id_line:-unavailable}"
  printf '%s' "$id_line" | grep -q 'uid=0'
}

kill_renderer() {
  if ! have_root; then
    echo "No adb root (uid is not 0). kill -9 of the WebView renderer is skipped."
    echo "Falling back to send-trim-memory RUNNING_CRITICAL and am kill."
    echo "am kill only stops the app when it is in the background."
    adb shell input keyevent KEYCODE_HOME
    sleep 1
    adb shell am send-trim-memory "$PKG" RUNNING_CRITICAL || true
    adb shell am kill "$PKG" || true
    return 0
  fi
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
echo "A recovering map logs 'QC.Map reload process-gone' or 'QC.Map reload heartbeat-missed'."
echo "QC.Map heartbeat is printed only in dev builds."
