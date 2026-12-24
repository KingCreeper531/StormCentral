"""Train: train.py <pieces folder> <out .pt> <minutes> [option=value ...]"""
import glob, json, os, sys, time
import numpy as np, torch, torch.nn.functional as F
import net as N

torch.set_num_threads(int(os.environ.get("THREADS", 4)))
WEIGHT = torch.tensor([1, 1, 1.5, 2, 3, 5, 8.0])  # rare levels say little by themselves
EDGE = 16

def load(files, rng, group=24):
    """Pieces from a mix of starts, forever."""
    while True:
        for i in range(0, len(files), group):
            zs = [np.load(files[j]) for j in rng.permutation(len(files))[:group]]
            x, f, m = (np.concatenate([z[k] for z in zs]) for k in ("x", "flow", "meta"))
            yield x, f, m, rng.permutation(len(x))

def batch(x, f, m):
    """Tensors, half of them mirrored west to east would teach wrong things about weather, so nothing is."""
    x = torch.from_numpy(x); seen = x != 255
    q = x.float() / 2 * seen
    lat, lon = 55 - (torch.tensor(m[:, 1]) + 160) * 0.02, -130 + (torch.tensor(m[:, 2]) + 160) * 0.02
    return q[:, :4], torch.from_numpy(f), N.facts(torch.tensor(m[:, 3]), torch.tensor(m[:, 4]), lat, lon), q[:, 4:], seen[:, 4:] & seen[:, 3:4], torch.tensor(m[:, 0]).float()

def loss_of(net, b, bf16=True):
    past, flow, facts, truth, seen, w = b
    with torch.no_grad():
        scans = N.align(past, flow); half = F.interpolate(flow, scale_factor=4, mode="bilinear")
        # The truth is carried to the storms, not the chances to the truth: one picture per lead in place of one per level.
        truth, ok = N.fetch_back(truth, seen, flow)
        truth, ok = truth[..., EDGE:-EDGE, EDGE:-EDGE], ok[..., EDGE:-EDGE, EDGE:-EDGE]
    with torch.autocast("cpu", torch.bfloat16, enabled=bf16): raw = net(scans.to(memory_format=torch.channels_last), half, facts)
    raw = raw[..., EDGE:-EDGE, EDGE:-EDGE].float().unflatten(1, (len(N.LEADS), len(N.LEVELS)))
    per = []
    for k, level in enumerate(N.LEVELS):
        p = raw[:, :, k]
        l = F.softplus(p) - p * (truth >= level)
        per.append((l * ok).mean((2, 3)) * w[:, None])
    per = torch.stack(per, 2)
    return (per * WEIGHT).sum(2).mean(), per.detach().mean(0)

if __name__ == "__main__":
    folder, out, minutes = sys.argv[1], sys.argv[2], float(sys.argv[3])
    opt = {"lr": 2e-3, "batch": 16, "dims": "32,48,64,96,128", "start": "", "seed": 0, **dict(a.split("=") for a in sys.argv[4:])}
    rng = np.random.default_rng(int(opt["seed"])); torch.manual_seed(int(opt["seed"]))
    files = sorted(f for f in glob.glob(f"{folder}/*.npz") if ".tmp" not in f)
    dims = tuple(map(int, opt["dims"].split(",")))
    net = N.Net(dims).to(memory_format=torch.channels_last)
    if opt["start"]: net.load_state_dict(torch.load(opt["start"])["net"])
    slow = torch.optim.swa_utils.AveragedModel(net, multi_avg_fn=torch.optim.swa_utils.get_ema_multi_avg_fn(0.998), use_buffers=True)
    adam = torch.optim.AdamW(net.parameters(), float(opt["lr"]), weight_decay=0.01)
    print(sum(p.numel() for p in net.parameters()), "numbers,", len(files), "starts", flush=True)
    t0, step, seen, size, saved = time.time(), 0, [], int(opt["batch"]), time.time()
    done = False
    while not done:
        for x, f, m, order in load(files, rng):
            for i in range(0, len(order) - size + 1, size):
                part = (time.time() - t0) / 60 / minutes
                if part >= 1: done = True; break
                lr = float(opt["lr"]) * min(1, (step + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * part) + 0.01)
                for g in adam.param_groups: g["lr"] = lr
                j = np.sort(order[i:i + size])
                net.train(); l, per = loss_of(net, batch(x[j], f[j], m[j]))
                adam.zero_grad(); l.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0); adam.step(); slow.update_parameters(net)
                step += 1; seen.append(l.item())
                if step % 50 == 0: print(step, round((time.time() - t0) / 60, 1), "min, loss", round(np.mean(seen[-200:]), 4), "lr", round(lr, 5), flush=True)
            if done or time.time() - saved > 600:
                torch.save({"net": slow.module.state_dict(), "dims": dims, "step": step}, out + ".part"); os.replace(out + ".part", out); saved = time.time()
            if done: break
