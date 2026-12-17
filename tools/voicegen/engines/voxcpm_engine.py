# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = [
#   "voxcpm==2.0.3",
#   "torch>=2.6,<2.9",  # VoxCPM2 2.0.3 uses torch.jit.script, which newer PyTorch removed
#   "torchaudio>=2.6,<2.9",
#   "soundfile>=0.12",
#   "numpy",
# ]
# ///
"""VoxCPM2 worker (D14, first choice): voice designed from a text description, no reference recording.

Run by voicegen.py as `uv run --script engines/voxcpm_engine.py <job.json>`; see engines/common.py for the job format.

Voice design: the description goes in parentheses before the text, "(A warm, friendly farmer ...)Trzy kury!".
If an item has a `reference`, it is one of VoxCPM2's own designed takes picked by the owner, passed as
`reference_wav_path` so every line keeps the same farmer voice. It is never a recording of a real person.

Params (voicegen.py --param key=value): cfg (guidance, default 2.0), steps (diffusion steps, default 10).
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402

MODEL = "openbmb/VoxCPM2"


def _mmap_safetensors(path: str) -> dict:
    """A safetensors file as tensors backed by a private memory map: nothing is copied into RAM up front."""
    import json
    import mmap
    import struct

    import torch

    dtypes = {"BF16": torch.bfloat16, "F16": torch.float16, "F32": torch.float32, "F64": torch.float64,
              "I64": torch.int64, "I32": torch.int32, "I16": torch.int16, "I8": torch.int8, "U8": torch.uint8,
              "BOOL": torch.bool}
    with open(path, "rb") as f:
        mm = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_COPY)
    (n,) = struct.unpack("<Q", mm[:8])
    header = json.loads(mm[8:8 + n])
    out = {}
    for name, info in header.items():
        if name == "__metadata__":
            continue
        start, end = info["data_offsets"]
        dt = dtypes[info["dtype"]]
        count = (end - start) // torch.empty((), dtype=dt).element_size()
        t = torch.frombuffer(mm, dtype=dt, count=count, offset=8 + n + start) if count else torch.empty(0, dtype=dt)
        out[name] = t.view(info["shape"])
    return out


def load(device: str, params: dict):
    import torch
    from voxcpm import VoxCPM

    # torch.compile only applies on CUDA; the denoiser is only for reference audio from microphones.
    kwargs = dict(load_denoiser=False, optimize=device.startswith("cuda"), device=device)
    if device != "cpu":
        return VoxCPM.from_pretrained(MODEL, **kwargs)
    # On the CPU it runs in bfloat16 (the checkpoint's dtype). VoxCPM2 builds the 2B model in float32 first (~9 GB)
    # and reads the whole checkpoint into memory, which an 8 GB machine can't do: build it straight in bfloat16 and
    # read the checkpoint through a memory map instead, so the peak is about the model's own size (~5 GB).
    import voxcpm.model.voxcpm2 as vm

    plain = vm.load_file
    vm.load_file = lambda path, device="cpu": _mmap_safetensors(path) if path.endswith("model.safetensors") else plain(path, device=device)
    old = torch.get_default_dtype()
    torch.set_default_dtype(torch.bfloat16)
    try:
        return VoxCPM.from_pretrained(MODEL, **kwargs)
    finally:
        torch.set_default_dtype(old)
        vm.load_file = plain


def synth(model, item: dict, params: dict):
    desc = (item.get("description") or "").strip()
    prompt = f"({desc}){item['text']}" if desc else item["text"]
    kwargs = dict(
        text=prompt,
        cfg_value=float(params.get("cfg", 2.0)),
        inference_timesteps=int(params.get("steps", 10)),
    )
    if item.get("reference"):
        kwargs["reference_wav_path"] = item["reference"]
    wav = model.generate(**kwargs)
    return wav, int(model.tts_model.sample_rate), prompt


if __name__ == "__main__":
    common.run("voxcpm", MODEL, load, synth)
