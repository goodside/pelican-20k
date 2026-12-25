"""Compare the two WebGL renderers at the exact same timeline positions.

Prerequisites: python -m pip install numpy pillow
Run reference.mjs and test.mjs --native --capture --bench first.
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parent / "work"
ref, live = [root / name for name in ("original", "chrome-full")]
a, b = [json.loads((d / "times.json").read_text()) for d in (ref, live)]
for key in ("gpu", "browser", "canvas"):
    assert a["info"][key] == b["info"][key], f"Different {key} in the two runs"


def image(path):
    with Image.open(path) as im:
        assert im.size == (1920, 1080)
        return np.asarray(im.convert("RGB"), dtype=np.int16)


def luma(x):
    return (x[..., 0] * .299 + x[..., 1] * .587 + x[..., 2] * .114).reshape(
        135, 8, 240, 8).transpose(0, 2, 1, 3).reshape(-1, 64)


def similarity(x, y):
    """Mean luminance SSIM over non-overlapping 8 x 8 tiles, no rescaling."""
    x, y = luma(x), luma(y)
    mx, my = x.mean(axis=1), y.mean(axis=1)
    vx, vy = x.var(axis=1), y.var(axis=1)
    cov = (x*y).mean(axis=1) - mx*my
    c1, c2 = (255*.01)**2, (255*.03)**2
    return ((2*mx*my+c1)*(2*cov+c2) / ((mx*mx+my*my+c1)*(vx+vy+c2))).mean()


results = []
print("Time  Reference ms   Live ms    Ratio  RGB MAE  Tile SSIM")
for x, y in zip(a["rows"], b["rows"], strict=True):
    assert x["t"] == y["t"] and x["scene"] == y["scene"]
    t = x["t"]
    p, q = (image(d / f"{t}.png") for d in (ref, live))
    mae = np.abs(p-q).mean()
    ssim = similarity(p, q)
    old, new = x["medianMs"], y["medianMs"]
    print(f"{t:4}  {old:12.1f} {new:9.1f} {old/new:7.1f}x {mae:8.2f} {ssim:10.4f}")
    results.append(dict(t=t, referenceMs=old, liveMs=new, mae=round(float(mae), 3),
                        ssim=round(float(ssim), 4)))
assert (live / "0.png").read_bytes() == (live / "end.png").read_bytes()
(root / "comparison.json").write_text(json.dumps(results, indent=2) + "\n")
