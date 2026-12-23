FROM node:24-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# The homepage shows numbers from the saved reports, read while it is built.
COPY reports /reports
RUN npm run build

FROM ghcr.io/astral-sh/uv:0.13-python3.12-trixie-slim AS python
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock README.md ./
RUN uv sync --locked --no-dev --no-install-project
COPY src ./src
RUN uv sync --locked --no-dev --no-editable

FROM python:3.12-slim-trixie
WORKDIR /app
RUN useradd --uid 1000 --create-home app
COPY --from=python /app/.venv /app/.venv
COPY --from=frontend /build/dist /app/frontend/dist
COPY models ./models
COPY reports ./reports
COPY evals/samples ./evals/samples
RUN mkdir data && chown app data
# MALLOC_ARENA_MAX keeps freed memory from staying with every thread.
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 AEROTRACE_HOME=/app AEROTRACE_LOW_MEMORY=true MALLOC_ARENA_MAX=2
USER app
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:'+__import__('os').environ.get('PORT','8000')+'/api/health/live', timeout=4)"]
# Creating tables and demo data is safe to repeat, so every start does it.
CMD ["sh", "-c", "aerotrace setup && exec aerotrace serve --host 0.0.0.0"]
