# Helped: TikTok Shop AI ad engine

Automated TikTok Shop affiliate carousels, with no need to handle the product. AI is used only where you need judgment: one Claude call per product writes the hook, caption, image prompts and video script. OpenAI's image model makes the photos, and Sora 2 makes a 12-second video with sound. Everything else is plain Python and cached on disk, so re-runs cost nothing.

```
data/products.csv ─rank─▶ new products ─Claude─▶ plan ─OpenAI images (from seller photo)─▶ 9:16 slides + hook
                                                                                          │
                                         queue/2026-12-02_1800_<product>/  ◀──────────────┘
```

## Folders

| Folder | What's in it |
|---|---|
| `data/products.csv` | Your product list: what to sell |
| `out/<product>/` | Work cache: `plan.json` and raw images. Delete a file to redo that step. |
| `queue/<YYYY-MM-DD_HHMM>_<product>/` | Finished post: `video.mp4`, `slide_1..4.jpg`, `caption.txt`, `checklist.txt`. The folder name is when to post it. |
| `posted/` | Move a queue folder here once it's live, so it's never made again |

## Daily run

```
pip install anthropic openai pillow pydantic pytest
export ANTHROPIC_API_KEY=...  OPENAI_API_KEY=...
python engine.py --count 3      # queue 3 new posts into the next free slots (12:00, 18:00, 21:00)
python engine.py --no-video     # photos only, skips Sora (about $1.20 per video)
```

## products.csv

`name, price, commission_rate, units_sold, product_url, image`

- Get the rows from TikTok Shop's Affiliate Center product marketplace, or Kalodata/FastMoss. `commission_rate` is a fraction, so 15% is `0.15`.
- `image` is the seller's listing photo URL, or a local path. The AI images are edited from it, so the ad shows the real product. Leave it empty and the images are generated from text alone, which is less accurate.

Products are ranked by `units_sold × price × commission_rate`. A product already in `queue/` or `posted/` is skipped.

## Posting (manual for now)

For each queue folder, in TikTok Studio: upload the slides as a photo post, attach the product from your showcase, turn **AI-generated content** ON, and schedule it for the time in the folder name. Then move the folder to `posted/`.

Tests: `python -m pytest`
