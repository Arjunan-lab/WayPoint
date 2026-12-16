import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DIST = BASE_DIR.parent / "frontend" / "dist"
SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_urlsafe(48)
DEBUG = os.getenv("DEBUG") == "1"
ALLOWED_HOSTS = [
    host.strip()
    for host in os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1,[::1],testserver").split(",")
    if host.strip()
]
render_host = os.getenv("RENDER_EXTERNAL_HOSTNAME", "").strip()
if render_host and render_host not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(render_host)
ROOT_URLCONF = "urls"
INSTALLED_APPS = ["rest_framework", "routing"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.gzip.GZipMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
WHITENOISE_ROOT = DIST if DIST.is_dir() else None
WHITENOISE_MAX_AGE = 3600
USE_TZ = True
TIME_ZONE = "UTC"
DATA_UPLOAD_MAX_MEMORY_SIZE = 2_000_000  # Up to 710 locations × 53 hourly readings
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.ScopedRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {"search": "90/min", "live": "10/min", "demo": "30/min"},
}
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "OPTIONS": {"MAX_ENTRIES": 2000},
    }
}
HERE_API_KEY = os.getenv("HERE_API_KEY", "")
OSRM_URL = os.getenv("OSRM_URL", "https://router.project-osrm.org").rstrip("/")
PUBLIC_WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
WEATHER_URL = os.getenv("WEATHER_URL", PUBLIC_WEATHER_URL)
BROWSER_WEATHER = bool(render_host) and WEATHER_URL == PUBLIC_WEATHER_URL
GEO_URL = os.getenv("GEO_URL", "https://geocoding-api.open-meteo.com/v1/search")
