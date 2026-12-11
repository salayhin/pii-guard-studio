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
# The Model: onnx-community's fp32 file made into int8 weights with float maths by quantize-model.py (ADR 0005,
# Runtime), and checked against the sha256 of the file the eval was run with. Needs Python with model-requirements.txt.
MODEL="$DIR/model_int8.onnx" MODEL_SUM=f25c5f8359366e28440e9fdfa9f0703ec4d6dae08e0b368a4c65a916f439d5d6
if ! { [ -f "$MODEL" ] && echo "$MODEL_SUM  $MODEL" | sha256_check >/dev/null 2>&1; }; then
  fetch $HF/onnx/model.onnx "$CACHE/gliner-fp32.onnx" 57af7f3d8d72a3ca4e5619c247344b4b5ee362a5ebcf307c0634d67b65e721c0
  "${PYTHON:-$(command -v python3 || command -v python)}" "$(dirname "$0")/quantize-model.py" "$CACHE/gliner-fp32.onnx" "$MODEL.part"
  echo "$MODEL_SUM  $MODEL.part" | sha256_check >/dev/null || { echo "sha256 mismatch for the quantized Model: check the onnx and numpy versions" >&2; rm -f "$MODEL.part"; exit 1; }
  mv "$MODEL.part" "$MODEL"
fi
fetch $HF/tokenizer.json "$DIR/tokenizer.json" 914bd3c8fb7b525af9e23b60d0ec7b1248ddb2b99014efd9c02ebeb022f8cab7

# Official ONNX Runtime. Archive members are written out with `unpack <archive> <member>` (to stdout).
unpack() { case "$1" in
  *.zip) if command -v unzip >/dev/null 2>&1; then unzip -p "$1" "$2"; else # the Windows runner's Git Bash has no unzip
    "${PYTHON:-$(command -v python3 || command -v python)}" -c 'import sys, zipfile; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))' "$1" "$2"; fi ;;
  *) tar -xzf "$1" -O "$2" ;;
esac; }
ORT=1.32.0 EXT=tgz
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) PKG=osx-arm64 SUM=8ddca23f532b9d4fbb279ba9b08dab6c0ac94fdc9aec2eb44a1db7049216c043 LIB=libonnxruntime.$ORT.dylib OUT=libonnxruntime.dylib ;;
  Linux-x86_64) PKG=linux-x64 SUM=bb169b7e374731730d2ae406fb39de7be4b315f413a9132efe896261c31bb503 LIB=libonnxruntime.so.$ORT OUT=libonnxruntime.so ;;
  Linux-aarch64) PKG=linux-aarch64 SUM=81a46251dd90da4122f4b9ceb4433f836fbc79ee1eddffca7c09033af81a1939 LIB=libonnxruntime.so.$ORT OUT=libonnxruntime.so ;;
  MINGW*-x86_64 | MSYS*-x86_64) PKG=win-x64 SUM=aaa1d04fcf86bd31e84b90bc0cbde80e632bd0720dcc5d8ba05c4fe45c09d127 LIB=onnxruntime.dll OUT=onnxruntime.dll EXT=zip ;;
  *) echo "warning: no ONNX Runtime for $(uname -s)-$(uname -m); the app will mask with Rules only" >&2; exit 0 ;;
esac
ARCHIVE="$CACHE/ort-$PKG-$ORT.$EXT"
fetch https://github.com/microsoft/onnxruntime/releases/download/v$ORT/onnxruntime-$PKG-$ORT.$EXT "$ARCHIVE" $SUM
unpack "$ARCHIVE" "onnxruntime-$PKG-$ORT/lib/$LIB" > "$DIR/$OUT"
for f in LICENSE ThirdPartyNotices.txt; do # shipped with the app (ner-model/07)
  unpack "$ARCHIVE" "onnxruntime-$PKG-$ORT/$f" > "$DIR/onnxruntime-$f"
done

# Intel Macs: Microsoft's last x86-64 Mac build is 1.23. One universal library, so each Mac loads its own half.
if [ "$PKG" = osx-arm64 ]; then
  X86=1.23.2
  fetch https://github.com/microsoft/onnxruntime/releases/download/v$X86/onnxruntime-osx-x86_64-$X86.tgz "$CACHE/ort-osx-x86_64-$X86.tgz" d10359e16347b57d9959f7e80a225a5b4a66ed7d7e007274a15cae86836485a6
  unpack "$CACHE/ort-osx-x86_64-$X86.tgz" ./onnxruntime-osx-x86_64-$X86/lib/libonnxruntime.$X86.dylib > "$CACHE/libonnxruntime-x86_64.dylib"
  unpack "$CACHE/ort-osx-x86_64-$X86.tgz" ./onnxruntime-osx-x86_64-$X86/ThirdPartyNotices.txt > "$DIR/onnxruntime-$X86-ThirdPartyNotices.txt"
  lipo -create "$DIR/$OUT" "$CACHE/libonnxruntime-x86_64.dylib" -output "$DIR/$OUT.part"
  codesign --force --sign - "$DIR/$OUT.part" # lipo leaves a signature codesign calls invalid; Tauri signs it again in the app
  mv "$DIR/$OUT.part" "$DIR/$OUT"
fi
