---
title: Terminus 1
emoji: 🧠
colorFrom: indigo
colorTo: purple
sdk: gradio
sdk_version: 4.44.0
app_file: app.py
pinned: false
license: other
license_name: compact-open-model-license-v1.0
short_description: 1.7B multilingual model for English and 8 Indic languages
---

# Terminus 1 — Hugging Face Space interface

Gradio chat interface for the Terminus 1 model. This repository is a standalone
copy of the deployment interface used for the Hugging Face Space demo.

## What it is

A single-file Gradio `ChatInterface` that loads the model once at startup and
reuses it across requests:

- `app.py` — the interface. Loads `compactintelligence-ai/Terminus-1` with
  `trust_remote_code=True` in bfloat16, applies the chat template, and generates
  greedily (256 new tokens, or 1024 with thinking mode enabled).
- `requirements.txt` — pinned runtime dependencies.
- `README.md` — this file. The YAML front matter above is the Space
  configuration; keep it if you deploy this to Hugging Face.

## Run locally

```bash
pip install -r requirements.txt
python app.py
```

Gradio prints a local URL. A GPU is recommended; `device_map="auto"` will fall
back to CPU but generation will be slow.

## Deploy as a Hugging Face Space

1. Create a Gradio Space (a GPU-backed Space needs a paid plan).
2. Upload `app.py`, `requirements.txt`, and this `README.md`.
3. The Space reads `app_file: app.py` from the front matter and starts the demo.

Or use the helper script from the source repository:

```bash
python release/create_space.py --space <user-or-org>/terminus-1
```

## Links

- Model: https://huggingface.co/compactintelligence-ai/Terminus-1
- GGUF: https://huggingface.co/compactintelligence-ai/Terminus-1-GGUF
- Code: https://github.com/varun29-git/terminus-1

## Notes

- The interface is a demo, not a production serving stack. It has no auth, rate
  limiting, or request queueing.
- `MODEL_ID` is hard-coded in `app.py`; change it to point at a different
  checkpoint.
