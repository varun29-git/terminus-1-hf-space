---
title: Terminus 1
emoji: 💬
colorFrom: blue
colorTo: yellow
sdk: docker
app_port: 7860
models:
- compactintelligence-ai/Terminus-1
- compactintelligence-ai/Terminus-1-GGUF
short_description: Compact multilingual intelligence by Compact Intelligence
startup_duration_timeout: 15m
---

# Terminus 1 · Compact Intelligence

The Compact Intelligence app interface, powered by Terminus 1 on a dedicated T4.
The design uses the logo, typography and neutral colors of [Compact Intelligence](https://compactintelligence.in/).

[Open the live Space](https://huggingface.co/spaces/Salvor-Hardin/Terminus-1) · [Mirrored Space revision](https://huggingface.co/spaces/Salvor-Hardin/Terminus-1/tree/bf32fd073ea2878f0b406203f7d07dc0a774adaa)

- English and Indic chat, streaming, Off/Low/High thinking, stop, copy and retry.
- Browser workspace with Markdown, CSV and sandboxed HTML previews, file import/export and pinning.
- Calculator, browser Python worker and local text-PDF search.
- Web lookup through the same-origin `/api/search` gateway: Google News RSS by default, or Tavily, Serper, or Brave when `TAVILY_API_KEY`, `SERPER_API_KEY`, or `BRAVE_API_KEY` is set as a Space secret.
- Voice where supported by the browser. External services need the visitor's own connection and permissions.

Chat inference is hosted. Workspace files and connection settings stay in the visitor's browser;
conversation text, tool results and relevant document excerpts are sent to the hosted model when used.
The application does not write transcripts or document uploads to server storage.
Anonymous usage counts use random browser identifiers and private, content-free
request metadata. You can opt out in Settings. See [usage privacy](https://salvor-hardin-terminus-1.hf.space/privacy/usage)
and the [counter documentation](USAGE.md).
Android-only actions and offline model execution require the Android app. This text-model demo does not accept image understanding requests.

[Android app](https://compactintelligence.in/terminus) · [Model](https://huggingface.co/compactintelligence-ai/Terminus-1) · [Technical report](https://compactintelligence.in/blog/terminus-1)

The previous basic chat interface remains available at `/classic`.

## Source and build

Adapted from the user-owned [Compact Intelligence app](https://github.com/jijiji077/compact-intelligence-app).
`frontend/` contains the hosted frontend source and lockfile. `web/` contains the
compiled build served by the Docker image. To rebuild the frontend, run the following
from the repository root with Node.js 24.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
node frontend/toolPolicy.test.mjs
```

Publish `frontend/dist/` as `web/` when updating the build and keep the third-party
notices in `web/THIRD_PARTY_NOTICES.txt`.

Deploy the repository to a Docker Space using the configuration above. The image
serves the checked-in web build and same-origin API on port 7860. The model
runtime fetches its pinned model at startup. Configure search provider keys as
Space secrets.
