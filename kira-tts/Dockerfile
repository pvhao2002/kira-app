# Three images from one lock file: the server (small, no model), the worker that reads and the painter. The last two have their
# model inside, so they start offline and every machine uses exactly the same files.
ARG QUANT=q8
FROM python:3.12-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.13.0 /uv /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1
WORKDIR /app
RUN useradd --uid 10001 --no-create-home app
COPY pyproject.toml uv.lock ./

FROM base AS server
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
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

# The painter. stable-diffusion.cpp is built here, for the CPU of this machine.
FROM python:3.12-slim AS engine
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates cmake g++ git make
RUN git clone --filter=blob:none https://github.com/leejet/stable-diffusion.cpp /src \
 && cd /src && git checkout 400a53052b71177602590abfb33f8a39829d7d0a \
 && git submodule update --init --depth 1 ggml
RUN cmake -S /src -B /build -DCMAKE_BUILD_TYPE=Release -DSD_WEBP=OFF -DSD_WEBM=OFF -DSD_OPENSSL=OFF
# One compiler for every 2 GB of free memory: four at once brought Kira VPS, which has no swap, to a standstill.
RUN jobs=$(awk -v cores="$(nproc)" '/^MemAvailable/ { n = int($2 / 2000000); print (n < 1 ? 1 : n > cores ? cores : n) }' /proc/meminfo) \
 && cmake --build /build --target sd-cli -j "$jobs" && strip /build/bin/sd-cli

# Qwen-Image-2.1-Turbo, for research only (Qwen Research License). q8 is closer to the original, q4 needs 3 GB less.
FROM base AS words
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
ADD --chmod=644 --checksum=sha256:e3d1a6e87c5cb31e054f2c3bc0dd82ffde052f613de5eef3665b7bd33c9b703e \
  https://huggingface.co/unsloth/Qwen3-VL-8B-Instruct-GGUF/resolve/b93a7ee713758252c555be4210c00540df954dc2/Qwen3-VL-8B-Instruct-UD-Q4_K_XL.gguf /models/words.gguf
ADD --chmod=644 --checksum=sha256:71879ffd5321e6d10c3c87513e2b474b1252efa7f3dec2969214a9bf06a6dd5c \
  https://huggingface.co/unsloth/Qwen-Image-2.1-FP8/resolve/bb21a8ba7f0371c19ad1f72c82a5e8fc10f39939/vae/qwen_image_2.1_vae_bf16.safetensors /models/vae.safetensors
FROM words AS model-q8
ADD --chmod=644 --checksum=sha256:399d2ddc3636f36456e2f5bfa57187da4e38721bc046430317f42a9eab5b1712 \
  https://huggingface.co/unsloth/Qwen-Image-2.1-Turbo-GGUF/resolve/bd53e520a64472adaff780da0b2f2d7eb1605e30/qwen-image-2.1-turbo-Q8_0.gguf /models/picture.gguf
FROM words AS model-q4
ADD --chmod=644 --checksum=sha256:8940e8b522af886e0c0f5afddf720e82dd223cb9a43580b5f61c4d740452ac20 \
  https://huggingface.co/unsloth/Qwen-Image-2.1-Turbo-GGUF/resolve/bd53e520a64472adaff780da0b2f2d7eb1605e30/qwen-image-2.1-turbo-Q4_K_M.gguf /models/picture.gguf

FROM model-${QUANT} AS painter
# First, so that nothing else runs while the engine is being built.
COPY --from=engine /build/bin/sd-cli /usr/local/bin/
RUN uv sync --frozen --no-dev --no-cache --no-install-project
# ADD --chmod=644 made the folder with 644 too, and then nobody but root can open what is in it.
RUN sd-cli --version && chmod 755 /models
COPY src src
RUN uv sync --frozen --no-dev --no-cache
USER app
RUN head -c 1 /models/picture.gguf /models/words.gguf /models/vae.safetensors > /dev/null
CMD ["python", "-m", "kira_tts.painter"]
