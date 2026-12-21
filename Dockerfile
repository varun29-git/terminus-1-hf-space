FROM ghcr.io/ggml-org/llama.cpp@sha256:41e284cc3866874a9913a10c073c6e7071ea81f64e90daf7393cdabe9b382da3

USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/venv
COPY requirements.txt /tmp/requirements.txt
RUN /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt
RUN if ! getent passwd 1000 >/dev/null; then useradd -m -u 1000 appuser; fi \
    && mkdir -p /home/appuser/app /home/appuser/models /home/appuser/.cache/gradio /home/appuser/.cache/cuda \
    && chown -R 1000:1000 /home/appuser
ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/home/appuser/.cache/huggingface \
    GRADIO_TEMP_DIR=/home/appuser/.cache/gradio \
    GRADIO_ANALYTICS_ENABLED=False \
    CUDA_CACHE_PATH=/home/appuser/.cache/cuda \
    CUDA_CACHE_MAXSIZE=1073741824
WORKDIR /home/appuser/app
COPY --chown=1000:1000 app.py chat_logic.py web_gateway.py usage_analytics.py warmup_tools.json ./
COPY --chown=1000:1000 web/ ./web/
USER 1000:1000
EXPOSE 7860
ENTRYPOINT ["python", "app.py"]
