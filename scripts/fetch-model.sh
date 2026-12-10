#!/bin/sh
# Downloads the bundled Model (ADR 0005) and the official ONNX Runtime for this platform into src-tauri/model/,
# pinned by version and sha256. Build-time only: the app itself never downloads anything.
set -eu
DIR="$(dirname "$0")/../src-tauri/model" # bundled as is: only what the app loads goes here
CACHE="$(dirname "$0")/../src-tauri/target"
mkdir -p "$DIR" "$CACHE"
# macOS has shasum; the Windows runner's Git Bash has only sha256sum.
sha256_check() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 -c -; else sha256sum -c -; fi; }
fetch() { # <url> <path> <sha256>
  if [ -f "$2" ] && echo "$3  $2" | sha256_check >/dev/null 2>&1; then return; fi
  curl -fL --retry 3 -o "$2.part" "$1"
  echo "$3  $2.part" | sha256_check >/dev/null || { echo "sha256 mismatch for $1" >&2; rm -f "$2.part"; exit 1; }
  mv "$2.part" "$2"
}

HF=https://huggingface.co/onnx-community/gliner_multi-v2.1/resolve/6ddaeb9413b0e71ad8457da1aab378a165b24058
fetch $HF/onnx/model_int8.onnx "$DIR/model_int8.onnx" 995058c82c5f570601dd8a0ba74ee60a392f764268bc5f628455e44dd3b476ec
fetch $HF/tokenizer.json "$DIR/tokenizer.json" 914bd3c8fb7b525af9e23b60d0ec7b1248ddb2b99014efd9c02ebeb022f8cab7

# Official ONNX Runtime: on arm64 it has the KleidiAI int8 kernels the eval was measured with (see ner.rs).
ORT=1.32.0
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) PKG=osx-arm64 SUM=8ddca23f532b9d4fbb279ba9b08dab6c0ac94fdc9aec2eb44a1db7049216c043 LIB=libonnxruntime.$ORT.dylib OUT=libonnxruntime.dylib ;;
  Linux-x86_64) PKG=linux-x64 SUM=bb169b7e374731730d2ae406fb39de7be4b315f413a9132efe896261c31bb503 LIB=libonnxruntime.so.$ORT OUT=libonnxruntime.so ;;
  Linux-aarch64) PKG=linux-aarch64 SUM=81a46251dd90da4122f4b9ceb4433f836fbc79ee1eddffca7c09033af81a1939 LIB=libonnxruntime.so.$ORT OUT=libonnxruntime.so ;;
  *) echo "warning: no ONNX Runtime for $(uname -s)-$(uname -m); the app will mask with Rules only" >&2; exit 0 ;;
esac
fetch https://github.com/microsoft/onnxruntime/releases/download/v$ORT/onnxruntime-$PKG-$ORT.tgz "$CACHE/ort-$PKG-$ORT.tgz" $SUM
tar -xzf "$CACHE/ort-$PKG-$ORT.tgz" -C "$DIR" --strip-components 2 "onnxruntime-$PKG-$ORT/lib/$LIB"
mv "$DIR/$LIB" "$DIR/$OUT"
for f in LICENSE ThirdPartyNotices.txt; do # shipped with the app (ner-model/07)
  tar -xzf "$CACHE/ort-$PKG-$ORT.tgz" -O "onnxruntime-$PKG-$ORT/$f" > "$DIR/onnxruntime-$f"
done
