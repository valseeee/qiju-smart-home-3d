FROM node:22-alpine AS web
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY third_party/ /build/third_party/
RUN npm run build

FROM python:3.12-slim AS service
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ backend/
COPY config/ config/
COPY sql/ sql/
COPY tests/ tests/
COPY --from=web /build/frontend/dist/ frontend/dist/
CMD ["uvicorn","backend.api:app","--host","0.0.0.0","--port","8765","--no-access-log"]
