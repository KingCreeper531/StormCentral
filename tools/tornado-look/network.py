"""
The TorNet baseline network (MIT Lincoln Laboratory, MIT license) rebuilt by hand as an ONNX file from the published
weights, and the input it wants. `python network.py weights.h5 out.onnx` writes the file.

Written from the paper's and the public code's description: four blocks of 3×3 convolutions that each see the
coordinates again, three 1×1 convolutions, and the highest value of the last map is the answer (a logit).
"""
import sys

import numpy as np

# DBZ, VEL, KDP, RHOHV, ZDR, WIDTH: the values that become -1 and 1.
LIMITS = [(-20.0, 60.0), (-60.0, 60.0), (-2.0, 5.0), (0.2, 1.04), (-1.0, 8.0), (0.0, 9.0)]
MISSING = -3.0


def scale(raw):
    """n × 14 × 120 × 240 in physical units (NaN: missing) → the network's numbers. The last two channels are masks."""
    x = np.array(raw, np.float32)
    for c, (lo, hi) in enumerate(LIMITS):
        x[:, 2 * c : 2 * c + 2] = (x[:, 2 * c : 2 * c + 2] - (lo + hi) / 2) / ((hi - lo) / 2)
    x[:, :12][np.isnan(x[:, :12])] = MISSING
    x[:, 12:] = np.nan_to_num(x[:, 12:])
    return x


def coordinates(range_lower_m):
    """Range and 1/range for a storm's grid that begins at this range (m): 2 × 120 × 240."""
    lo, hi = (range_lower_m + 250) * 1e-5, (range_lower_m + 60000 - 250) * 1e-5
    r = np.maximum(np.linspace(lo, hi, 240), 2125e-5)
    return np.stack([np.broadcast_to(r, (120, 240)), np.broadcast_to(1 / r, (120, 240))]).astype(np.float32)


def build(weights, out):
    import h5py
    import onnx
    from onnx import TensorProto, helper, numpy_helper

    f = h5py.File(weights)["layers"]
    nodes, init = [], []

    def const(name, a):
        init.append(numpy_helper.from_array(np.asarray(a, np.float32), name))
        return name

    def conv(layer, x, name, size, relu=True):
        v = f[layer]["vars"]
        k = const(name + "_k", np.transpose(v["0"][()], (3, 2, 0, 1)))
        b = const(name + "_b", v["1"][()])
        p = size // 2
        nodes.append(helper.make_node("Conv", [x, k, b], [name], kernel_shape=[size, size], pads=[p, p, p, p]))
        if not relu:
            return name
        nodes.append(helper.make_node("Relu", [name], [name + "_r"]))
        return name + "_r"

    def pool(x, name):
        # Halves, rounding up: an odd edge counts by itself.
        nodes.append(helper.make_node("MaxPool", [x], [name], kernel_shape=[2, 2], strides=[2, 2], auto_pad="SAME_UPPER"))
        return name

    x, c, n = "x", "coordinates", 0
    for block, convs in enumerate((2, 2, 3, 3)):
        for _ in range(convs):
            nodes.append(helper.make_node("Concat", [x, c], [f"cat{n}"], axis=1))
            layer = "coord_conv2d" + (f"_{n}" if n else "")
            x = conv(layer + "/conv", f"cat{n}", f"conv{n}", 3)
            n += 1
        x, c = pool(x, f"pool{block}"), pool(c, f"cpool{block}")
    x = conv("conv2d", x, "head0", 1)
    x = conv("conv2d_1", x, "head1", 1)
    x = conv("conv2d_2", x, "heatmap", 1, relu=False)
    nodes.append(helper.make_node("ReduceMax", [x], ["logit"], axes=[2, 3], keepdims=0))
    F = TensorProto.FLOAT
    graph = helper.make_graph(
        nodes,
        "tornet-baseline",
        [helper.make_tensor_value_info("x", F, ["n", 14, 120, 240]), helper.make_tensor_value_info("coordinates", F, ["n", 2, 120, 240])],
        [helper.make_tensor_value_info("logit", F, ["n", 1]), helper.make_tensor_value_info("heatmap", F, ["n", 1, 8, 15])],
        init,
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8
    onnx.checker.check_model(model)
    onnx.save(model, out)
    return sum(int(np.prod(i.dims)) for i in init)


class Network:
    def __init__(self, path, threads=1):
        import onnxruntime as ort

        o = ort.SessionOptions()
        o.intra_op_num_threads = threads
        o.inter_op_num_threads = 1
        self.s = ort.InferenceSession(path, o, providers=["CPUExecutionProvider"])

    def __call__(self, raw, range_lower_m, batch=8):
        """Probability per storm; raw as in `scale`, range_lower_m one per storm."""
        out = []
        for i in range(0, len(raw), batch):
            c = np.stack([coordinates(r) for r in range_lower_m[i : i + batch]])
            out.append(self.s.run(["logit"], {"x": scale(raw[i : i + batch]), "coordinates": c})[0][:, 0])
        z = np.concatenate(out) if out else np.zeros(0)
        return 1 / (1 + np.exp(-z.astype(np.float64)))


if __name__ == "__main__":
    print(build(sys.argv[1], sys.argv[2]), "parameters")
