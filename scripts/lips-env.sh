#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
umask 077
base=.runtime/lips
mkdir -p "$base"
if [ ! -f "$base/venv/bin/python" ];then uv venv --python 3.12 "$base/venv";fi
uv pip install --python "$base/venv/bin/python" torch==2.10.0 diffusers==0.36.0 transformers==4.57.6 opencv-python-headless==4.12.0.88 safetensors scipy
