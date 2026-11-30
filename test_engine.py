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
