FROM node:22-bookworm-slim AS client
WORKDIR /app/frontend
COPY frontend/package*.json frontend/.npmrc ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home waypoint
COPY backend/ ./
COPY --from=client /app/frontend/dist /app/frontend/dist
USER waypoint
EXPOSE 8000
CMD ["sh", "-c", "exec waitress-serve --listen=0.0.0.0:${PORT} --threads=6 wsgi:application"]
