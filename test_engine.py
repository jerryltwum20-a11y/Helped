from PIL import Image

from engine import H, W, fit, overlay, rank, slug


def test_rank_by_earnings():
    rows = [
        {"name": "cheap", "units_sold": "10000", "price": "1", "commission_rate": "0.1"},  # 1000
        {"name": "best", "units_sold": "500", "price": "50", "commission_rate": "0.2"},   # 5000
        {"name": "mid", "units_sold": "1000", "price": "20", "commission_rate": "0.1"},   # 2000
    ]
    assert [r["name"] for r in rank(rows, 2)] == ["best", "mid"]


def test_fit_and_overlay():
    for size in [(1024, 1536), (2000, 800)]:
        img = overlay(fit(Image.new("RGB", size, "gray")), "Santa can u give me a man dressed like this")
        assert img.size == (W, H)


def test_slug():
    assert slug("Fresh Breath Strips - Peppermint!") == "fresh-breath-strips-peppermint"


def test_next_slots_skips_past_and_taken():
    from datetime import datetime

    from engine import next_slots
    now = datetime(2026, 12, 1, 13, 0)
    taken = {datetime(2026, 12, 1, 18, 0)}
    assert next_slots(taken, now, 3) == [
        datetime(2026, 12, 1, 21, 0), datetime(2026, 12, 2, 12, 0), datetime(2026, 12, 2, 18, 0)]
