#!/bin/bash
# How a Field feels in real Safari: pans, zooms and drags it, and prints frame times (p95 and worst, in ms).
# Usage: scripts/feel.sh "http://127.0.0.1:7420/?field=<name>"   (needs Safari > Develop > Allow JavaScript from Apple Events)
# It moves the camera and drags one Tink: point it at a copy of your data (tinking web --data-dir=<copy> --port <n>).
S="$(cd "$(dirname "$0")" && pwd)"
osascript <<OSA
tell application "Safari"
  make new document with properties {URL:"$1"}
  delay 1
  set w to front window
  set t to current tab of w
  delay 7
  set js to (do shell script "cat $S/feel.js")
  do JavaScript "${2:-0}" in t
  delay 1.5
  do JavaScript js in t
  set res to ""
  repeat 260 times
    delay 0.5
    set res to (do JavaScript "window.__bench || ''" in t)
    if res is not "" then exit repeat
  end repeat
  if res is "" then set res to "STUCK after: " & (do JavaScript "String(window.__last)" in t)
  close w
  return res
end tell
OSA
