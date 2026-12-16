#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
umask 077
mkdir -p .runtime/lips/{muse,vae,whisper}
cd .runtime/lips
fetch_model(){
  local url="$1" dest="$2" digest="${3:-}"
  if [ ! -s "$dest" ]; then
    curl --retry 4 --connect-timeout 25 --speed-limit 1000 --speed-time 45 -fsSL -C - "$url" -o "$dest.part"
    if [ -n "$digest" ];then echo "$digest  $dest.part" | shasum -a 256 -c -; fi
    mv "$dest.part" "$dest"
  fi
  if [ -n "$digest" ];then echo "$digest  $dest" | shasum -a 256 -c -; fi
}
hf=https://huggingface.co
fetch_model "$hf/TMElyralab/MuseTalk/resolve/main/musetalkV15/unet.pth" muse/unet.pth 7ebf6c98c181e20838e4c0054e96e944ac60d5d692cc01db42839fe11b787007
fetch_model "$hf/TMElyralab/MuseTalk/resolve/main/musetalkV15/musetalk.json" muse/config.json
fetch_model "$hf/stabilityai/sd-vae-ft-mse/resolve/main/config.json" vae/config.json
fetch_model "$hf/stabilityai/sd-vae-ft-mse/resolve/main/diffusion_pytorch_model.safetensors" vae/diffusion_pytorch_model.safetensors
for f in config.json preprocessor_config.json model.safetensors; do fetch_model "$hf/openai/whisper-tiny/resolve/main/$f" "whisper/$f"; done
fetch_model "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx" yunet.onnx
