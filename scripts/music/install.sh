#!/bin/sh
set -eu
cd "$(dirname "$0")"
if command -v uv >/dev/null; then
  uv venv --allow-existing --python 3.11 .venv
  uv pip install --python .venv/bin/python -r requirements.txt
else
  python3.11 -m venv .venv
  .venv/bin/pip install --no-cache-dir -r requirements.txt
fi
curl -fsSL --retry 3 https://storage.googleapis.com/audioset/yamnet.tflite -o yamnet.tmp
echo "e193da5676a2fdb7a3702c10fba62aa27d76f64e4534467443811c1a2ff1667d  yamnet.tmp" | sha256sum -c -
mv yamnet.tmp yamnet.tflite
