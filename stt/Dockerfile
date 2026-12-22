# The speech worker. It holds no data; the model is downloaded on first use, into a volume.
FROM ghcr.io/astral-sh/uv:python3.13-trixie-slim
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    HF_HOME=/models
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY src src
RUN uv sync --frozen --no-dev --no-editable
# A new volume takes this owner.
RUN useradd --create-home worker && mkdir /models && chown worker:worker /models
USER worker
EXPOSE 8100
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["/app/.venv/bin/python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8100/health', timeout=4)"]
CMD ["/app/.venv/bin/uvicorn", "stt.app:app", "--host", "0.0.0.0", "--port", "8100"]
