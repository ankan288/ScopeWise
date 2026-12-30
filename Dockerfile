FROM node:24-bookworm-slim AS frontend
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-hin tesseract-ocr-ben && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY api/requirements.txt api/
RUN pip install --no-cache-dir -r api/requirements.txt
COPY api/app api/app
COPY api/assign_owner.py api/provision_owner.py api/migrate_sqlite.py api/
COPY fixtures fixtures
COPY contracts contracts
COPY planning planning
COPY prompts prompts
COPY --from=frontend /web/dist web/dist
RUN mkdir /data && chown 10001:10001 /data
ENV SCOPEWISE_DB_PATH=/data/scopewise.db
USER 10001:10001
EXPOSE 8000
CMD ["sh","-c","cd api && exec python -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log"]
