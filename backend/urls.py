from django.conf import settings
from django.http import FileResponse, JsonResponse
from django.urls import path

from routing.views import Plan, Search


def index(request):
    target = settings.DIST / "index.html"
    if not target.exists():
        return JsonResponse(
            {"detail": "Start Vite or build the frontend first."}, status=503
        )
    return FileResponse(target.open("rb"), content_type="text/html")


urlpatterns = [
    path("", index),
    path(
        "api/health",
        lambda _: JsonResponse({"ok": True, "truck": bool(settings.HERE_API_KEY)}),
    ),
    path("api/places", Search.as_view()),
    path("api/plan", Plan.as_view()),
]
