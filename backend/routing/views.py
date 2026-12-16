from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .geometry import distance
from .planner import plan
from .providers import ServiceError, places


class Place(serializers.Serializer):
    name = serializers.CharField(max_length=250)
    x = serializers.FloatField(min_value=-179, max_value=179)
    y = serializers.FloatField(min_value=-82, max_value=82)

    def validate(self, value):
        import math

        if not all(math.isfinite(value[k]) for k in ("x", "y")):
            raise serializers.ValidationError("Enter valid coordinates.")
        return value


class Journey(serializers.Serializer):
    demo = serializers.BooleanField(default=False)
    origin = Place(required=False)
    destination = Place(required=False)
    departure = serializers.DateTimeField()
    reference = serializers.DateTimeField(required=False)
    load = serializers.IntegerField(min_value=0, max_value=250000)
    interval = serializers.ChoiceField(choices=(10, 25, 50))
    refresh = serializers.BooleanField(default=False)
    client_weather = serializers.BooleanField(default=False)
    forecast = serializers.DictField(required=False)

    def validate(self, data):
        if "forecast" in data and (
            data["demo"] or not data["client_weather"] or not settings.BROWSER_WEATHER
        ):
            raise serializers.ValidationError("Unexpected forecast data.")
        if data["demo"]:
            return data
        if not all(k in data for k in ("origin", "destination")):
            raise serializers.ValidationError("Select the origin and destination.")
        a, b = [(data[k]["x"], data[k]["y"]) for k in ("origin", "destination")]
        if not 1 <= distance(a, b) <= 2350 or abs(a[0] - b[0]) > 90:
            raise serializers.ValidationError(
                "Select locations 1 to 2,350 miles apart in the same region."
            )
        now = timezone.now()
        if (
            not now - timedelta(minutes=2)
            <= data["departure"]
            <= now + timedelta(hours=72)
        ):
            raise serializers.ValidationError(
                "Choose a departure within the next 72 hours."
            )
        return data


class Search(APIView):
    throttle_scope = "search"

    def get(self, request):
        q = request.query_params.get("q", "").strip()
        if not 2 <= len(q) <= 100:
            return Response({"detail": "Enter 2–100 characters."}, status=400)
        try:
            return Response(places(q))
        except ServiceError as exc:
            return Response({"detail": str(exc)}, status=503)


class Plan(APIView):
    def post(self, request):
        if (
            int(request.META.get("CONTENT_LENGTH") or 0)
            > settings.DATA_UPLOAD_MAX_MEMORY_SIZE
        ):
            return Response({"detail": "Trip request is too large."}, status=413)
        form = Journey(data=request.data)
        form.is_valid(raise_exception=True)
        self.throttle_scope = "demo" if form.validated_data["demo"] else "live"
        self.check_throttles(request)
        try:
            result = plan(dict(form.validated_data, here=bool(settings.HERE_API_KEY)))
        except ServiceError as exc:
            return Response({"detail": str(exc)}, status=503)
        return Response(result)
