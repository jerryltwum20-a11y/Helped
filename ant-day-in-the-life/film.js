// THE FILM — director's layer. Dispatches each shot to the scene the ChatGPT worker drew (scenes.js),
// and adds the title card, chapter cards, transitions, captions and the ending. Pure function of t.
(function () {
  const U = globalThis.U, G = globalThis.G, S = globalThis.SCORE, Studio = globalThis.Studio, Subs = globalThis.Subs;
  const TL = S.TL;
  const W = G.W, H = G.H;
  const { clamp, ease } = U;
  let SUBS = [];

  const shotAt = (t) => { for (const s of TL.shots) if (t >= s.t0 && t < s.t1) return s; return null; };

  function fallback(ctx, t, sh) { // used only if a scene is missing: never a blank frame
    ctx.fillStyle = '#EADFC8'; ctx.fillRect(0, 0, W, H);
    globalThis.Ant.ant(ctx, { x: W / 2, y: 860, s: 1.4, color: '#B5462F', walk: sh.lt * 1.5, helmet: '#3E7CC4' });
  }

  function drawShot(ctx, t, s) {
    const sh = { t0: s.t0, t1: s.t1, lt: t - s.t0, u: clamp((t - s.t0) / (s.t1 - s.t0)), si: s.si, ci: s.ci, visual: s.visual, narration: s.narration };
    const fn = (globalThis.SCENES || {})[s.scene];
    ctx.save();
    try { (fn || fallback)(ctx, t, sh); } catch (e) { ctx.restore(); ctx.save(); fallback(ctx, t, sh); }
    ctx.restore();
  }

  function titleCard(ctx, t) {
    ctx.fillStyle = '#F3E7CF'; ctx.fillRect(0, 0, W, H);
    const p = ease.outBack(clamp((t - 0.4) / 0.6), 2);
    G.text(ctx, 'YOUR DAY', W / 2, 400, { size: 150 * p, fam: 'Bungee', color: '#2A2320', align: 'center' });
    G.text(ctx, 'AS AN ANT', W / 2, 560, { size: 150 * p, fam: 'Bungee', color: '#B5462F', align: 'center' });
    const x = U.lerp(-200, W + 200, clamp(t / TL.intro));
    globalThis.Ant.ant(ctx, { x, y: 820, s: 1.1, color: '#B5462F', walk: t * 1.8, helmet: '#3E7CC4', eyes: 'happy', mouth: 'grin' });
  }

  function chapterCard(ctx, t, s) {
    // a paper banner drops in, holds, and lifts away during the first 2.2 s of a chapter
    const lt = t - s.t0;
    if (lt > 2.6) return;
    const inP = ease.outBack(clamp(lt / 0.45), 1.6), outP = ease.inQuad(clamp((lt - 2.0) / 0.5));
    const y = U.lerp(-260, H / 2 - 110, inP) - outP * 900;
    ctx.save();
    ctx.fillStyle = `rgba(20,16,12,${0.35 * (1 - outP) * clamp(lt / 0.3)})`; ctx.fillRect(0, 0, W, H);
    G.tornPaper(ctx, W / 2 - 560, y, 1120, 220, { fill: '#FBF3E2', seed: s.ci + 5, shadow: true });
    const parts = s.chapter.match(/^(\d+)\.\s*(.*)$/) || [null, String(s.ci + 1), s.chapter];
    G.text(ctx, 'CHAPTER ' + parts[1], W / 2, y + 78, { size: 44, fam: 'Bungee', color: '#B5462F', align: 'center' });
    G.text(ctx, parts[2], W / 2, y + 160, { size: 70, fam: 'Patrick Hand', weight: 400, color: '#2A2320', align: 'center' });
    ctx.restore();
  }

  function chapterLabel(ctx, t, s) { // small persistent label, top-left
    if (t - s.t0 < 2.6 && s.card) return;
    const parts = s.chapter.match(/^(\d+)\.\s*(.*)$/) || [null, String(s.ci + 1), s.chapter];
    G.decor(() => {
      ctx.save(); ctx.globalAlpha = 0.85;
      G.rrect(ctx, 40, 34, 22 + G.measure(ctx, parts[1] + '  ' + parts[2], 34, 'Patrick Hand', 400), 54, 12, { fill: 'rgba(251,243,226,0.9)', lw: 3, seed: s.ci });
      G.text(ctx, parts[1] + '  ' + parts[2], 52, 72, { size: 34, fam: 'Patrick Hand', weight: 400, color: '#2A2320' });
      ctx.restore();
    });
  }

  function endCard(ctx, t) {
    const lt = t - TL.end;
    ctx.fillStyle = '#141A33'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) G.star(ctx, U.hash(i, 1) * W, U.hash(i, 2) * H * 0.7, 3 + U.hash(i, 3) * 5, { fill: '#FFF1D2', rot: t * 0.2 + i });
    const a = clamp(lt / 1.0);
    G.text(ctx, 'Good night, Pip.', W / 2, 420, { size: 110, fam: 'Patrick Hand', weight: 400, color: '#F6EBD6', align: 'center', alpha: a });
    G.text(ctx, 'Next time: YOUR DAY AS A DOG', W / 2, 560, { size: 56, fam: 'Bungee', color: '#F2C14E', align: 'center', alpha: clamp((lt - 1.5) / 0.8) });
    globalThis.Ant.ant(ctx, { x: W / 2 - 80, y: 860, s: 1.0, color: '#B5462F', eyes: 'closed', mouth: 'smile', helmet: '#3E7CC4' });
    globalThis.Ant.ant(ctx, { x: W / 2 + 120, y: 860, s: 1.0, color: '#3C6E9E', eyes: 'closed', mouth: 'smile', facing: -1 });
  }

  function captions(ctx, t) {
    if (!SUBS.length) return;
    Subs.draw(ctx, t, SUBS, { style: 'box', size: 44, y: H - 70, maxW: W - 360 });
  }

  Studio.film({
    async init() {
      const vo = await Studio.loadJSON('out/voice.json');
      if (vo) SUBS = Subs.fromVoice(vo, { maxWords: 9, hold: 0.3 });
    },
    draw(ctx, t) {
      if (t < TL.intro) { titleCard(ctx, t); return; }
      if (t >= TL.end) { endCard(ctx, t); return; }
      const s = shotAt(t);
      if (!s) return;
      drawShot(ctx, t, s);
      // soft cut: a quick dip at shot boundaries inside a chapter
      const into = t - s.t0, left = s.t1 - t;
      const dip = Math.max(clamp(1 - into / 0.25), clamp(1 - left / 0.2)) * (s.card && into < 0.5 ? 0 : 0.5);
      if (dip > 0.01) { ctx.fillStyle = `rgba(20,16,12,${dip})`; ctx.fillRect(0, 0, W, H); }
      if (s.card) chapterCard(ctx, t, s);
      chapterLabel(ctx, t, s);
      captions(ctx, t);
    },
    post: { paper: 0.35, vignette: 0.25, grain: 0.04 },
  });
})();
