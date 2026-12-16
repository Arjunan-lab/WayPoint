"""Rebuild the bundled offline sample with the same code as live planning."""

import json
from datetime import UTC, datetime
from pathlib import Path

from routing.planner import plan

if __name__ == "__main__":
    sample = plan(
        dict(
            demo=True,
            departure=datetime(2026, 1, 1, 14, tzinfo=UTC),
            load=32000,
            interval=25,
        )
    )
    sample.pop("generated")
    sample.pop("departure")
    target = Path(__file__).resolve().parents[1] / "frontend" / "public" / "demo.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(
        json.dumps(sample, separators=(",", ":"), ensure_ascii=False), encoding="utf8"
    )
