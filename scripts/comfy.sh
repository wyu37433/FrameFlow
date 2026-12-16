#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
export PYTHONDONTWRITEBYTECODE=1
umask 077
version=0.49.0
base="$PWD/.runtime/comfy"
core="$base/ComfyUI-$version"
if [[ ${1:-} == install ]]; then
 command -v uv >/dev/null || { echo "需要先安装 uv";exit 1; }
 command -v ffmpeg >/dev/null || { echo "需要先安装 FFmpeg";exit 1; }
 mkdir -p "$base"
 if [[ ! -f "$core/main.py" ]]; then
   curl -fLSs --retry 2 "https://codeload.github.com/Comfy-Org/ComfyUI/tar.gz/refs/tags/v$version" -o "$base/core.tgz"
   echo "51868dcbf3f88a8eaa6f5f4d9d302f36d306ac916adce5eaff59b3e7bffc7ba6  $base/core.tgz" | shasum -a 256 -c -
   tar xzf "$base/core.tgz" -C "$base"
 fi
 if [[ ! -e "$core/.venv/bin/python" ]]; then uv venv --python 3.12 "$core/.venv";fi
 uv pip install --python "$core/.venv/bin/python" -r "$core/requirements.txt"
fi
if [[ ! -e "$core/.venv/bin/python" ]];then echo "请先运行 npm run comfy:install";exit 1;fi
if [[ ! -e "$core/custom_nodes/FrameFlow" ]];then
 ln -s ../../../../comfy/FrameFlow "$core/custom_nodes/FrameFlow"
fi
cd "$core"
exec .venv/bin/python main.py --listen 127.0.0.1 --port "${FF_COMFY_PORT:-8188}" --cpu --offline --disable-auto-launch --disable-all-custom-nodes --whitelist-custom-nodes FrameFlow
