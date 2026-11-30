# Helped: TikTok Shop content engine

The idea comes from a creator video: don't have an AI make every post in chat. That burns a lot of usage. Have it build a small engine once. Code does the repetitive work. AI is used only where you need judgment (the hook, the caption, the image prompts) and for the images themselves.

```
products.csv ──rank──▶ top N ──Claude (1 call)──▶ hook + caption + 4 image prompts
                                   │
                          OpenAI images (cached) ──▶ crop 9:16 + hook text ──▶ out/<product>/
```

Each product ends up in its own folder, `out/<product>/`, with `slide_1..4.jpg` and `caption.txt`, ready to post as a photo carousel. A slideshow rendered as a video isn't allowed on TikTok.

## Setup

```
pip install anthropic openai pillow pydantic pytest
export ANTHROPIC_API_KEY=...  OPENAI_API_KEY=...
python engine.py products.csv --top 3
```

## Workflow

1. **Research.** Export this week's best-selling products for your country from a TikTok Shop analytics site (Kalodata, FastMoss, EchoTik). Save them as `products.csv` with the columns from `products.example.csv`. `commission_rate` is a fraction, so 15% is `0.15`.
2. **Product photo (optional).** Add a real product photo path in the `image` column. Images are then edited from that photo, so the product looks right. Otherwise they're generated from text alone.
3. **Run.** Products are ranked by `units_sold × price × commission_rate`. Every step is cached: re-running skips work that's already done. To redo a step, delete `plan.json` or a `raw/N.png`.
4. **Post.** Upload the slides in TikTok Studio, attach the product from the Shop showcase so you earn commission, and schedule the post. Turn on TikTok's **AI-generated content** label: it's required for realistic AI images.

Tests: `python -m pytest`
