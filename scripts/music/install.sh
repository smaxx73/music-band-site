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
# Transcription des notes (Spotify, licence Apache 2.0), pour les accords. Seul le modèle sert,
# 200 Ko : le paquet lui-même tirerait TensorFlow et Librosa.
curl -fsSL --retry 3 https://files.pythonhosted.org/packages/99/0e/3a36d22562daeb0ae3c78ac78da3f8dba96543c5576ed57d4acb8ddbab5b/basic_pitch-0.4.0-py2.py3-none-any.whl -o basic_pitch.whl
echo "738adb503aae7fdfc7d1e1511aa0ce35052315f260a19531ef4c356708425db0  basic_pitch.whl" | sha256sum -c -
.venv/bin/python -c "import zipfile; open('basic_pitch.tflite', 'wb').write(zipfile.ZipFile('basic_pitch.whl').read('basic_pitch/saved_models/icassp_2022/nmp.tflite'))"
rm basic_pitch.whl
