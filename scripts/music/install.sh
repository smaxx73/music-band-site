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
# 200 Ko : le paquet lui-même tirerait TensorFlow.
curl -fsSL --retry 3 https://files.pythonhosted.org/packages/99/0e/3a36d22562daeb0ae3c78ac78da3f8dba96543c5576ed57d4acb8ddbab5b/basic_pitch-0.4.0-py2.py3-none-any.whl -o basic_pitch.whl
echo "738adb503aae7fdfc7d1e1511aa0ce35052315f260a19531ef4c356708425db0  basic_pitch.whl" | sha256sum -c -
.venv/bin/python -c "import zipfile; open('basic_pitch.tflite', 'wb').write(zipfile.ZipFile('basic_pitch.whl').read('basic_pitch/saved_models/icassp_2022/nmp.tflite'))"
rm basic_pitch.whl
# Séparation des pistes : HTDemucs (Meta), 170 Mo, exporté sans ses transformées de Fourier. Le code
# est sous licence MIT ; celle des poids n'est pas tranchée par leur auteur (données d'entraînement en
# partie réservées à la recherche). Version figée : l'adresse porte la révision du dépôt.
if ! echo "e528a932a7d091e15938369135569884b62c2193fb11044c3d4a0d4c7b9221af  htdemucs.onnx" | sha256sum -c - 2>/dev/null; then
  curl -fsSL --retry 3 https://huggingface.co/Ghilda/htdemucs-onnx/resolve/850cd89461d0817276337061c29e6abceb86d75f/htdemucs.onnx -o htdemucs.tmp
  echo "e528a932a7d091e15938369135569884b62c2193fb11044c3d4a0d4c7b9221af  htdemucs.tmp" | sha256sum -c -
  mv htdemucs.tmp htdemucs.onnx
fi
# Librosa compile ses fonctions au premier appel et garde le résultat à côté de lui. Le faire ici,
# seul : deux analyses qui rempliraient ce cache en même temps le laisseraient corrompu.
NUMBA_NUM_THREADS=1 .venv/bin/python - <<'PY'
import librosa
import numpy as np
y = np.sin(np.arange(22050 * 8) * .06).astype('f')
librosa.estimate_tuning(y=y, sr=22050, n_fft=8192, resolution=.01)
c = abs(librosa.cqt(y=y, sr=22050, hop_length=1024, n_bins=252, bins_per_octave=36))
librosa.feature.chroma_cqt(C=librosa.decompose.hpss(c)[0], sr=22050, bins_per_octave=36, hop_length=1024)
flux = (np.arange(700) % 43 == 0).astype('f')
librosa.beat.beat_track(onset_envelope=flux, sr=11025, hop_length=128, bpm=np.full(700, 120.), trim=False)
PY
