#!/bin/bash
# Prep layers and render the Blender animation for every scene that has art and no clip yet.
cd "$(dirname "$0")/.."
FIRST=${1:-19}; LAST=${2:-72}
for s in $(seq $FIRST $LAST); do
  n=$(printf %03d $s)
  [ -f blender/clips/scene_$n.mp4 ] && continue
  img=$(python3 -c "import json;print(json.load(open('clip_plan.json'))[$s-1]['img'])")
  [ -f "$img" ] || { echo "scene $s: no art yet"; continue; }
  [ -f blender/layers/scene_$n/layers.json ] || python3 blender/prep_layers.py $s 2>&1 | grep '^scene'
  python3 blender/animate_scene.py $s 2>&1 | grep -E '^wrote|Error|Traceback' || echo "scene $s: render failed"
done
