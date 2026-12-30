# Two images from one lock file: the server (small, no model) and the worker (with the model inside, so it starts offline
# and every machine reads with exactly the same files).
FROM python:3.12-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.13.0 /uv /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1
WORKDIR /app
RUN useradd --uid 10001 --no-create-home app
COPY pyproject.toml uv.lock ./

FROM base AS server
RUN uv sync --frozen --no-dev --no-cache --extra server --no-install-project
COPY src src
RUN uv sync --frozen --no-dev --no-cache --extra server && mkdir /data && chown app /data
ENV DATA_DIR=/data HOST=0.0.0.0 HF_HOME=/tmp/hf HF_HUB_DISABLE_XET=1
USER app
CMD ["python", "-m", "kira_tts.app"]

FROM base AS worker
RUN uv sync --frozen --no-dev --no-cache --extra worker --no-install-project
ENV HF_HOME=/models OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 NUMBA_CACHE_DIR=/tmp MPLCONFIGDIR=/tmp
COPY deploy/fetch_model.py /tmp/
RUN python /tmp/fetch_model.py
# ONNX Runtime reports usage to Microsoft unless told not to.
ENV HF_HUB_OFFLINE=1 ORT_DISABLE_TELEMETRY=1
COPY src src
RUN uv sync --frozen --no-dev --no-cache --extra worker \
 && python -c "from kira_tts.worker import encode, load_voice; encode(load_voice().infer('Xin chào.', voice='Mai Anh'))"
USER app
CMD ["python", "-m", "kira_tts.worker"]
