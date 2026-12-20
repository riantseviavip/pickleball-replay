#!/bin/zsh
set -eu
here="${0:A:h}"
blender=/Applications/Blender.app/Contents/MacOS/Blender
if [[ ! -x "$blender" ]]; then
  print -u2 'Установи Blender в папку «Программы».'
  exit 1
fi
if (( $# )); then
  src="${1:A}"
else
  src="$(/usr/bin/osascript -e 'POSIX path of (choose file with prompt "Выбери JSON из Pickleball Replay" of type {"public.json"} default location (path to downloads folder))')" || exit 0
fi
[[ -f "$src" && "${src:e:l}" == json ]] || { print -u2 'Требуется JSON из Pickleball Replay.'; exit 1; }
cd -- "$here"
mkdir -p "$PWD/Повторы"
target="$PWD/Повторы/${src:t:r}.blend"
n=1
while [[ -e "$target" ]]; do
  (( n += 1 ))
  target="$PWD/Повторы/${src:t:r} ($n).blend"
done
print 'Собираю корт, движения игроков и размеченные полёты мяча…'
"$blender" -b --factory-startup -t 4 --python-exit-code 1 -P "$PWD/build_replay.py" -- "$src" -o "$target"
print "Сохранено $target"
if [[ "${LH_NO_OPEN:-0}" != 1 ]]; then
  /usr/bin/open -a Blender "$target"
fi
