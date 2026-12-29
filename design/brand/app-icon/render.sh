#!/bin/bash
# Renders every *.icon beside this script with Icon Composer's ictool, into ./png, then packs renders.tgz
cd "$(dirname "$0")" || exit 1
T="/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool"
mkdir -p png
r(){ local i=$1 rend=$2 px=$3 sc=$4; shift 4; "$T" "$i.icon" --export-image --output-file "png/$i-$rend-$px.png" --platform iOS --rendition "$rend" --width "$px" --height "$px" --scale "$sc" --design-generation 27 "$@" >>render.log 2>&1 || echo "FAIL $i $rend $px"; }
for d in *.icon; do i=${d%.icon}
  for rend in Default Dark ClearLight ClearDark; do r "$i" $rend 512 1; done
  for rend in TintedLight TintedDark; do r "$i" $rend 512 1 --tint-color 0.15 --tint-strength 0.75; done
  for px in 60 40 29; do r "$i" Default $px 3; done
  r "$i" Dark 60 3
done
tar czf renders.tgz png render.log; ls png | wc -l; tail -5 render.log
