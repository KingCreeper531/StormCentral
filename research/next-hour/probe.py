"""A network of the right shape with random numbers, to measure time and memory: probe.py <out.onnx>"""
import os, sys
import numpy as np, onnx
from onnx import numpy_helper
m, r = onnx.load(os.path.join(os.path.dirname(__file__), "probe-shape.onnx")), np.random.default_rng(0)
for t in m.graph.initializer:
    if t.doc_string == "random": t.CopyFrom(numpy_helper.from_array((r.standard_normal(tuple(t.dims)) * 0.05).astype(np.float32), t.name))
onnx.save(m, sys.argv[1])
