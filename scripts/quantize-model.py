"""Makes the bundled Model (ADR 0005, "Runtime"): GLiNER multi v2.1 with int8 weights and float maths, so it scores the
same on every processor. scripts/fetch-model.sh runs it at build time and checks the result's sha256.

Usage: python scripts/quantize-model.py <model.onnx> <out.onnx>
  <model.onnx>: onnx/model.onnx (fp32) from onnx-community/gliner_multi-v2.1 at the revision fetch-model.sh pins
  needs scripts/model-requirements.txt (the versions the pinned file was made with)

onnx-community's model_int8.onnx quantizes activations at run time too, and that only stays accurate with KleidiAI's
i8mm kernels (Apple M2 or later). Here each MatMul weight is stored as int8 columns with one float scale each, behind a
Cast and a Mul that ONNX Runtime folds back into float weights when it loads the Model. The word embedding (192M of the
280M weights) keeps int8 rows with one scale each and is turned to float per token after the Gather, so it stays int8 in
memory too.
"""
import sys

import numpy as np, onnx
from onnx import helper, numpy_helper

FLOAT = onnx.TensorProto.FLOAT
src, dst = sys.argv[1], sys.argv[2]
m = onnx.load(src)
g = m.graph
inits = {i.name: i for i in g.initializer}
emb = next(n for n in inits if n.endswith('word_embeddings.weight'))
# DeBERTa reuses some query/key weights through Identity
ident = {n.output[0]: n.input[0] for n in g.node if n.op_type == 'Identity' and n.input[0] in inits}


def int8(name, axis):
    """Replaces a float initializer with <name>_q8 (int8) and <name>_scale (max |w| / 127 along `axis`)."""
    w = numpy_helper.to_array(inits[name])
    scale = (np.abs(w).max(axis, keepdims=True) / 127).astype(np.float32)
    q = np.round(w / np.where(scale == 0, 1, scale)).astype(np.int8)
    g.initializer.remove(inits[name])
    g.initializer.extend([numpy_helper.from_array(q, name + '_q8'), numpy_helper.from_array(scale, name + '_scale')])


done, weights, nodes = set(), [], []
for n in g.node:
    w = ident.get(n.input[1], n.input[1]) if n.op_type == 'MatMul' else None
    if w in inits and len(inits[w].dims) == 2 and w not in done:
        int8(w, 0)
        done.add(w)
        # First in the graph, so every user (Identity included) comes after: the float weight keeps its name
        weights += [helper.make_node('Cast', [w + '_q8'], [w + '_f'], to=FLOAT), helper.make_node('Mul', [w + '_f', w + '_scale'], [w])]
    if n.op_type == 'Gather' and n.input[0] == emb:
        if emb not in done:
            int8(emb, 1)
            done.add(emb)
        ids, out = n.input[1], n.output[0]
        nodes += [helper.make_node('Gather', [emb + '_q8', ids], [out + '_q8']), helper.make_node('Gather', [emb + '_scale', ids], [out + '_s']),
                  helper.make_node('Cast', [out + '_q8'], [out + '_f'], to=FLOAT), helper.make_node('Mul', [out + '_f', out + '_s'], [out])]
        continue
    nodes.append(n)
assert emb in done and len(done) > 80, f'only {len(done)} weights quantized'
del g.node[:]
g.node.extend(weights + nodes)
onnx.checker.check_model(m)
onnx.save(m, dst)
print(f'{len(done)} weights to int8: {dst}')
