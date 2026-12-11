#!/bin/zsh
# Remakes the website's app screenshots (assets/screens/) from a RedLine release.
#
#   zsh tools/app-screenshots.sh <tag> <scratch folder>          export, build, render, crop
#   zsh tools/app-screenshots.sh --crop-only <scratch folder>     crop again from <scratch>/raw
#
# Example: zsh tools/app-screenshots.sh v2.0.0 /private/tmp/rl-site-shots
#
# What it does, following the app's CLAUDE.md ("Testing on this Mac"):
#   1. Exports the tag from the app repo (git archive, never the working tree) into <scratch>/app-src.
#   2. Builds it once, Debug, with nice -n 15 (someone may be playing a game).
#   3. Renders hidden copies, one at a time, each with its own keychain service and throwaway settings:
#      --ui-snapshot (every window screen), --snapshot (the real HUD), --clean-test (a made-up home folder).
#      Each copy is stopped by its own pid only. The window frame SwiftUI saves into the shared settings is
#      read before and put back after.
#   4. Crops and encodes the pictures below into assets/screens/ (JPEG q 0.8 at 2x and 1x; HUD renders PNG at 2x).
#   5. Removes the test copy's data and cache folders.
#
# Before anything goes into the repo, LOOK AT EVERY RAW PNG AND EVERY OUTPUT. Nothing personal may show: names,
# pictures, emails (only you@example.com), app and file names of the Mac that rendered them, /Users/ paths,
# Wi-Fi or volume names beyond "Macintosh HD", or the old spelling of the name. Crop; never paint over text.
# The crops below are for 2.0.0's layout; a later release may move things, so check each output by eye.
#
# Never used, on purpose: the update window shots (a made-up release), the account profile (a made-up name),
# Delete Account (the pages describe it in words), the made-up fans and benchmark demos, the horizontal HUD page shot
# (it names the app in front), the Detailed HUD renders (same), Clean's Apps and Memory parts (real app names).
set -euo pipefail

SITE=${0:A:h:h}
APP_REPO=${REDLINE_APP_REPO:-$HOME/Documents/RedLine}
SERVICE=redline-test-site
FLAGS=(--keychain-service $SERVICE -visible NO -update.automatic '<false/>' -globalHotkeys NO -account.started YES
       -AppleLanguages '(en)' -AppleLocale en_GB)

if [[ ${1:-} == --crop-only ]]; then
  CROP_ONLY=1; SCRATCH=${2:?scratch folder}
else
  CROP_ONLY=0; TAG=${1:?tag, e.g. v2.0.0}; SCRATCH=${2:?scratch folder}
fi
RAW=$SCRATCH/raw
TOOLS=$SCRATCH/tools
OUT=$SITE/assets/screens
mkdir -p $RAW $TOOLS $OUT

# The two helpers (crop/encode, settings check), built once.
[[ -x $TOOLS/shotkit ]] || nice -n 15 swiftc -O $SITE/tools/screenshots/shotkit.swift -o $TOOLS/shotkit
[[ -x $TOOLS/prefs ]]   || nice -n 15 swiftc -O $SITE/tools/screenshots/prefs.swift -o $TOOLS/prefs

if (( ! CROP_ONLY )); then
  # 1 + 2: export and build.
  rm -rf $SCRATCH/app-src; mkdir -p $SCRATCH/app-src
  git -C $APP_REPO archive $TAG | tar -x -C $SCRATCH/app-src
  nice -n 15 xcodebuild -project $SCRATCH/app-src/RedLine.xcodeproj -scheme RedLine -configuration Debug \
    -derivedDataPath $SCRATCH/app-build build > $SCRATCH/build.log 2>&1 || { tail -20 $SCRATCH/build.log; exit 1; }
  APP=$SCRATCH/app-build/Build/Products/Debug/RedLine.app

  # 3: render, one hidden copy at a time.
  $TOOLS/prefs read > $SCRATCH/prefs-before.txt
  run_copy() {   # run_copy <name> <args…>: launches hidden, waits for it to quit (at most 10 minutes)
    local name=$1; shift
    mkdir -p $RAW/logs
    open -n -g -j --stdout $RAW/logs/$name.out --stderr $RAW/logs/$name.err $APP --args $FLAGS "$@"
    sleep 2
    local pid; pid=$(pgrep -f "$APP/Contents/MacOS/RedLine" | head -1 || true)
    local waited=0
    while [[ -n $pid ]] && kill -0 $pid 2>/dev/null; do
      sleep 2; (( waited += 2 ))
      if (( waited > 600 )); then echo "$name: still running after 10 minutes, stopping pid $pid"; kill -9 $pid; break; fi
    done
    echo "$name: done"
  }
  rm -rf $RAW/ui $RAW/hud $RAW/clean; mkdir -p $RAW/ui $RAW/hud $RAW/clean
  run_copy ui    --ui-snapshot $RAW/ui
  run_copy hud   --snapshot $RAW/hud
  run_copy clean --clean-test $RAW/clean --tall
  grep -c 'clean-test: ok' $RAW/logs/clean.out | sed 's/^/clean-test ok: /'
  $TOOLS/prefs restore $SCRATCH/prefs-before.txt

  # 5: the test copy's folders.
  rm -rf "$HOME/Library/Application Support/Redline/Test/$SERVICE" "$HOME/Library/Caches/Redline/Test/$SERVICE"
fi

# 4: crop and encode. Crops are x,y,w,h in the raw PNG's pixels (2x).
jpeg() {   # jpeg <name> <raw png> <crop> <2x width>: writes <name>@2x.jpg and <name>@1x.jpg
  local name=$1 src=$2 crop=$3 w=$4
  $TOOLS/shotkit $src $OUT/$name@2x.jpg --crop $crop --width $w --quality 0.8
  $TOOLS/shotkit $src $OUT/$name@1x.jpg --crop $crop --width $(( w / 2 )) --quality 0.8
}
png2x() {  # png2x <name> <raw png> <crop> [width]: the HUD renders, PNG at 2x only
  if [[ -n ${4:-} ]]; then $TOOLS/shotkit $2 $OUT/$1@2x.png --crop $3 --width $4
  else $TOOLS/shotkit $2 $OUT/$1@2x.png --crop $3; fi
}
# The whole window, Live page (hero, features). Real readings of the Mac that rendered it.
jpeg mac-live              $RAW/ui/6-live.png                     0,0,2360,1600        1280
# HUD page: modes, layout, the live preview.
jpeg mac-hud               $RAW/ui/7-hud.png                      500,0,1860,1600      1120
# The see-through preview (35% opacity, 80% size) over the Bright backdrop.
jpeg mac-hud-see-through   $RAW/ui/16-hud-see-through-tall.png    1548,90,620,1470     620
# Fans: both fans (fan 2 set by hand for the picture) and the temperatures.
jpeg mac-fans              $RAW/ui/14-fans-tall.png               530,80,1770,1500     1120
# Benchmarks with no run yet: Compare (Geekbench 7 averages) and the rankings.
jpeg mac-benchmarks-compare  $RAW/ui/25-benchmarks-empty.png      530,1110,1770,1580   1120
jpeg mac-benchmarks-rankings $RAW/ui/25-benchmarks-empty.png      530,2680,1770,1180   1120
# Clean against the made-up home folder (sample data): the overview with its six parts.
jpeg mac-clean             $RAW/clean/11-everything.png           536,458,1754,950     1120
# Settings: the electricity preset, menu-bar readings, shortcuts, Copy Diagnostics.
jpeg mac-settings-energy   $RAW/ui/9-settings.png                 534,320,1756,700     1120
jpeg mac-settings-menu-bar $RAW/ui/27-settings-tall.png           535,1385,1756,420    1120
jpeg mac-settings-shortcuts $RAW/ui/27-settings-tall.png          535,2517,1756,1030   1120
jpeg mac-settings-help     $RAW/ui/27-settings-tall.png           535,3537,1756,330    1120
# Change Password, the dialog only (the page behind shows Delete Account and a snapshot-only sidebar). Cropped 12 pt
# inside the dialog: its corners are continuous (24 pt), so a crop at its edge showed the page behind in the corner
# the frame's round corner didn't cover. The frame draws the outline instead.
jpeg mac-account-password  $RAW/ui/29-account-change-password.png 764,238,832,1124     832
# The real HUD, rendered by the app at 100% opacity.
png2x hud-balanced         $RAW/hud/balanced.png                  56,56,708,1608
png2x hud-fps              $RAW/hud/fps.png                       56,56,668,132
png2x hud-horizontal       $RAW/hud/balanced-horizontal-1512.png  52,52,2690,569

echo "Now look at every file in $OUT before it goes into the repo."
