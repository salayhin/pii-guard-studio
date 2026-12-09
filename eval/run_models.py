"""Runs each candidate Model over every sentence set in SETS and writes <out>/<name>.json for score.test.ts (ADR 0005).

Usage: python run_models.py <download-dir> [candidate ...]   (needs onnxruntime, tokenizers, huggingface_hub, gliner, janome, optimum)
GLiNER's "incorrect regex pattern" warning on load is a false alarm: see ADR 0005, "Tokenizer warning".
Offsets are Python string indices; they equal JS UTF-16 offsets because the test set has no characters outside the BMP.
"""
import json, pathlib, re, sys, time

import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer

ROOT = pathlib.Path(__file__).parent
CACHE = pathlib.Path(sys.argv[1])
MARK = re.compile(r'\{([POL]):([^}]*)\}')
# Sentence file -> output folder. Sets whose file is missing are skipped; private/ is git-ignored.
SETS = {'ner-sentences.txt': 'out', 'ner-holdout.txt': 'out/holdout', 'private/ner-sentences.txt': 'private/out'}

# Every label set mapped onto the app's three types; anything else (product, event, misc) is dropped.
TYPE = {'PER': 'NAME', '人名': 'NAME',
        'ORG': 'ORG', 'ORG-P': 'ORG', 'ORG-O': 'ORG', '法人名': 'ORG', '政治的組織名': 'ORG', 'その他の組織名': 'ORG',
        'LOC': 'LOCATION', 'INS': 'LOCATION', '地名': 'LOCATION', '施設名': 'LOCATION',
        'person': 'NAME', 'organization': 'ORG', 'location': 'LOCATION'}


JA = '\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f'
JA_RUN = re.compile(f'[{JA}]+')


def get(repo, path):
    return pathlib.Path(hf_hub_download(repo, path, cache_dir=CACHE))


def quantized(repo, path, name):
    """Dynamic int8 quantization, the same build the app would ship."""
    from onnxruntime.quantization import QuantType, quantize_dynamic
    dst = CACHE / f'{name}-int8.onnx'
    if not dst.exists():
        quantize_dynamic(str(get(repo, path)), str(dst), weight_type=QuantType.QInt8)
    return dst


def token_classifier(onnx_path, tok_path, cfg_path, english=False):
    sess = ort.InferenceSession(str(onnx_path), providers=['CPUExecutionProvider'])
    inputs = {i.name for i in sess.get_inputs()}
    tok = Tokenizer.from_file(str(tok_path))
    id2label = json.loads(pathlib.Path(cfg_path).read_text())['id2label']

    def run(text):
        # An English model sees Japanese as spaces: same offsets, and "Chrisが" stops being one unknown word.
        enc = tok.encode(JA_RUN.sub(lambda m: ' ' * len(m.group()), text) if english else text)
        feed = {'input_ids': [enc.ids], 'attention_mask': [enc.attention_mask], 'token_type_ids': [enc.type_ids]}
        logits = sess.run(None, {k: np.array(v, dtype=np.int64) for k, v in feed.items() if k in inputs})[0][0]
        probs = np.exp(logits - logits.max(-1, keepdims=True))
        probs /= probs.sum(-1, keepdims=True)
        spans, cur = [], None  # cur = [start, end, type, [scores]]
        for (s, e), p, special in zip(enc.offsets, probs, enc.special_tokens_mask):
            if special or s == e:
                continue
            label = id2label[str(int(p.argmax()))]
            tag, ent = (label[0], label[2:]) if label[:2] in ('B-', 'I-') else ('I', label)
            typ = TYPE.get(ent)
            # A subword glued to the previous token continues it even when tagged B.
            if typ and cur and cur[2] == typ and (tag == 'I' or s == cur[1]):
                cur[1] = e
                cur[3].append(float(p.max()))
                continue
            if cur:
                spans.append(cur)
            cur = [s, e, typ, [float(p.max())]] if typ else None
        if cur:
            spans.append(cur)
        out = []
        for s, e, typ, scores in spans:
            while s < e and text[s].isspace(): s += 1
            while e > s and text[e - 1].isspace(): e -= 1
            if s < e:
                out.append([s, e, typ, round(sum(scores) / len(scores), 4)])
        return out

    return run, onnx_path.stat().st_size + pathlib.Path(tok_path).stat().st_size


CHAR_SPLIT_WORDS = re.compile(f'[{JA}]+|[^\\W{JA}]+(?:[-_\'][^\\W{JA}]+)*|\\S')
CHAR_SPLIT = re.compile(f'[{JA}]|[^\\W{JA}]+(?:[-_\'][^\\W{JA}]+)*|\\S')


def gliner(splitter):
    from gliner import GLiNER
    repo, file = 'onnx-community/gliner_multi-v2.1', 'onnx/model_int8.onnx'
    m = GLiNER.from_pretrained(repo, load_onnx_model=True, onnx_model_file=file, cache_dir=CACHE)
    if splitter == 'tiny':  # TinySegmenter: ~25 KB of weights instead of a ~48 MB dictionary
        import tinysegmenter
        seg = tinysegmenter.TinySegmenter()

        def split(t):
            pos = 0
            for chunk in CHAR_SPLIT_WORDS.finditer(t):
                if JA_RUN.fullmatch(chunk.group()):
                    p = chunk.start()
                    for w in seg.tokenize(chunk.group()):
                        yield w, p, p + len(w)
                        p += len(w)
                else:
                    yield chunk.group(), chunk.start(), chunk.end()
        m.data_processor.words_splitter = split
    elif splitter == 'char':  # Japanese per character, other words whole
        m.data_processor.words_splitter = lambda t: ((x.group(), x.start(), x.end()) for x in CHAR_SPLIT.finditer(t))
    else:
        from gliner.data_processing.tokenizer import WordsSplitter
        m.data_processor.words_splitter = WordsSplitter(splitter)

    def run(text):
        return [[e['start'], e['end'], TYPE[e['label']], round(float(e['score']), 4)]
                for e in m.predict_entities(text, ['person', 'organization', 'location'], threshold=0.3)]

    return run, get(repo, file).stat().st_size + get(repo, 'tokenizer.json').stat().st_size


def mizuiro():
    from optimum.exporters.onnx import main_export
    repo, d = 'Mizuiro-sakura/deberta-v2-base-japanese-finetuned-ner', CACHE / 'mizuiro-onnx'
    if not (d / 'model.onnx').exists():
        main_export(repo, output=d, task='token-classification', cache_dir=CACHE)
    from onnxruntime.quantization import QuantType, quantize_dynamic
    q = CACHE / 'mizuiro-int8.onnx'
    if not q.exists():
        quantize_dynamic(str(d / 'model.onnx'), str(q), weight_type=QuantType.QInt8)
    return token_classifier(q, d / 'tokenizer.json', d / 'config.json')


CANDIDATES = {
    'gliner-char': lambda: gliner('char'),
    'gliner-janome': lambda: gliner('janome'),
    'gliner-tiny': lambda: gliner('tiny'),
    'bert-base-ner': lambda: token_classifier(get('Xenova/bert-base-NER', 'onnx/model_int8.onnx'),
                                              get('Xenova/bert-base-NER', 'tokenizer.json'), get('Xenova/bert-base-NER', 'config.json'), english=True),
    'distilbert-ner': lambda: token_classifier(quantized('dslim/distilbert-NER', 'onnx/model.onnx', 'distilbert-ner'),
                                               get('dslim/distilbert-NER', 'tokenizer.json'), get('dslim/distilbert-NER', 'config.json'), english=True),
    'tsmatz-ja': lambda: token_classifier(get('jiting/xlm-roberta-ner-japanese_onnx', 'onnx/model_quantized.onnx'),
                                          get('jiting/xlm-roberta-ner-japanese_onnx', 'tokenizer.json'),
                                          get('jiting/xlm-roberta-ner-japanese_onnx', 'config.json')),
    'mizuiro-ja': mizuiro,
}

for name in sys.argv[2:] or CANDIDATES:
    run, size = CANDIDATES[name]()
    for file, out in SETS.items():
        if not (ROOT / file).exists():
            continue
        texts = [MARK.sub(lambda m: m.group(2), l.split('|', 1)[1])
                 for l in (ROOT / file).read_text().splitlines() if l and not l.startswith('#')]
        if not texts:
            continue
        chars = sum(map(len, texts))
        run(texts[0])  # warm-up
        t = time.perf_counter()
        spans = [run(x) for x in texts]
        ms = (time.perf_counter() - t) * 1000
        (ROOT / out).mkdir(parents=True, exist_ok=True)
        (ROOT / out / f'{name}.json').write_text(json.dumps({'sizeMB': round(size / 1e6, 1), 'msPer2000': round(ms * 2000 / chars), 'spans': spans}, ensure_ascii=False))
        print(f'{name} on {file}: {size / 1e6:.0f} MB, {ms * 2000 / chars:.0f} ms per 2,000 chars', flush=True)
