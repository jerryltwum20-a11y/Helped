// ANT — a stickman-style ant: three body blobs, six stick legs, two antennae, big cartoon eyes.
// Pure function of its options (and t for the walk cycle), so every render worker draws it the same.
(function () {
  const G = globalThis.G, U = globalThis.U;
  const INK = '#2A2320';

  // o: {x, y (feet), s, facing (1 right / -1 left), color, walk (cycle phase, NaN = standing),
  //     eyes: 'normal'|'happy'|'wide'|'closed'|'worried'|'focus', mouth: 'smile'|'open'|'o'|'flat'|'grin',
  //     look, antWave, carry: fn(ctx) drawn above the head, carrySize, strain (0..1), rot, sy, sx,
  //     tag: name label, crown, helmet, seed}
  function ant(ctx, o) {
    const s = o.s || 1, f = o.facing || 1, seed = o.seed || 1;
    const col = o.color || '#B5462F';
    const t = G.t || 0;
    const walking = o.walk !== undefined && !Number.isNaN(o.walk);
    const ph = walking ? o.walk : 0;
    const strain = o.strain || 0;
    const bob = walking ? Math.abs(Math.sin(ph * Math.PI * 2)) * 6 : Math.sin(t * 2 + seed) * 1.5;

    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.scale(f * s * (o.sx || 1), s * (o.sy || 1));
    if (o.rot) ctx.rotate(o.rot * f);

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath(); ctx.ellipse(0, 2, 95, 12, 0, 0, Math.PI * 2); ctx.fill();

    const bodyY = -62 - bob + strain * 10;
    const ab = { x: -58, y: bodyY + 4 }, th = { x: 0, y: bodyY - 4 }, hd = { x: 56, y: bodyY - 30 - strain * 6 };

    // legs: 3 pairs from the thorax, tripod gait (legs 0,2 of one side + 1 of the other move together)
    const lw = 6;
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < 3; i++) {
        const grp = (i + side) % 2;
        const p = walking ? Math.sin((ph + grp * 0.5) * Math.PI * 2) : 0;
        const lift = walking ? Math.max(0, Math.cos((ph + grp * 0.5) * Math.PI * 2)) * 14 : 0;
        const hipX = th.x - 16 + i * 16, hipY = th.y + 10;
        const footX = hipX + (i - 1) * 46 + p * 22 + (side ? 8 : -8);
        const kneeX = (hipX + footX) / 2 + (i - 1) * 8, kneeY = hipY - 26 - lift * 0.5;
        const alpha = side ? 1 : 0.55; // far legs paler: reads as depth
        G.line(ctx, [[hipX, hipY], [kneeX, kneeY], [footX, -lift]], { color: alpha < 1 ? '#6B5B55' : INK, lw, seed: seed * 7 + i + side * 3 });
      }
    }

    // abdomen, thorax, head
    G.ellipse(ctx, ab.x, ab.y, 44, 34, { fill: col, lw: 5, seed: seed + 1, hatch: { color: 'rgba(0,0,0,0.13)', gap: 9 } });
    G.ellipse(ctx, th.x, th.y, 24, 19, { fill: col, lw: 5, seed: seed + 2 });
    // waist links
    G.line(ctx, [[ab.x + 40, ab.y - 2], [th.x - 22, th.y]], { color: INK, lw: 5, seed: seed + 3 });
    G.line(ctx, [[th.x + 20, th.y - 6], [hd.x - 26, hd.y + 10]], { color: INK, lw: 5, seed: seed + 4 });
    G.ellipse(ctx, hd.x, hd.y, 34, 30, { fill: G.tint ? G.tint(col, 0.08) : col, lw: 5, seed: seed + 5 });

    // antennae (wave when talking / sniffing)
    const aw = (o.antWave || 0.3) * Math.sin(t * 6 + seed);
    for (let k = 0; k < 2; k++) {
      const bx = hd.x + 6 + k * 12, by = hd.y - 26;
      const mx = bx + 18 + k * 6, my = by - 34 + aw * 6;
      const ex = mx + 26 + aw * 10, ey = my - 4 + aw * 8 * (k ? -1 : 1);
      G.line(ctx, [[bx, by], [mx, my], [ex, ey]], { color: INK, lw: 4, seed: seed + 10 + k });
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(ex, ey, 5, 0, Math.PI * 2); ctx.fill();
    }

    // eyes
    const eyes = o.eyes || 'normal', look = o.look || 0;
    const blink = U.hash(Math.floor(t * 1.3), seed) < 0.12 && (t * 1.3) % 1 < 0.12;
    const ex0 = hd.x + 8, ey0 = hd.y - 6;
    for (let k = 0; k < 2; k++) {
      const ex = ex0 + k * 18 - 4, r = eyes === 'wide' ? 12 : 10;
      if (eyes === 'closed' || blink) { G.line(ctx, [[ex - 7, ey0], [ex + 7, ey0]], { color: INK, lw: 4, seed: seed + 20 + k }); continue; }
      if (eyes === 'happy') { G.line(ctx, [[ex - 8, ey0 + 3], [ex, ey0 - 5], [ex + 8, ey0 + 3]], { color: INK, lw: 4, seed: seed + 20 + k }); continue; }
      ctx.fillStyle = '#FFF8EC'; ctx.beginPath(); ctx.arc(ex, ey0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(ex + 3 + look * 3, ey0 + (eyes === 'worried' ? 2 : 0), eyes === 'focus' ? 3.5 : 5, 0, Math.PI * 2); ctx.fill();
      if (eyes === 'worried' || eyes === 'focus') G.line(ctx, [[ex - 9, ey0 - 15 + (eyes === 'worried' ? (k ? -3 : 3) : (k ? 3 : -3))], [ex + 9, ey0 - 15]], { color: INK, lw: 3, seed: seed + 30 + k });
    }
    // mouth
    const mouth = o.mouth || 'smile', mx = hd.x + 18, my = hd.y + 13;
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath();
    if (mouth === 'open' || mouth === 'o') { ctx.fillStyle = '#5A1E1E'; ctx.ellipse(mx, my + 2, mouth === 'o' ? 5 : 8, mouth === 'o' ? 6 : 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    else if (mouth === 'flat') { ctx.moveTo(mx - 7, my); ctx.lineTo(mx + 7, my); ctx.stroke(); }
    else if (mouth === 'grin') { ctx.arc(mx, my - 4, 10, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
    else { ctx.arc(mx, my - 3, 7, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke(); }
    if (strain > 0.3) { // sweat drop
      const d = (t * 1.5 + seed) % 1;
      ctx.fillStyle = 'rgba(120,190,255,0.9)'; ctx.beginPath(); ctx.arc(hd.x - 30, hd.y - 10 + d * 30, 5, 0, Math.PI * 2); ctx.fill();
    }

    if (o.crown) G.poly(ctx, [[hd.x - 20, hd.y - 26], [hd.x - 14, hd.y - 50], [hd.x - 4, hd.y - 34], [hd.x + 6, hd.y - 54], [hd.x + 14, hd.y - 34], [hd.x + 24, hd.y - 48], [hd.x + 22, hd.y - 24]], { fill: '#F2C14E', lw: 4, seed: seed + 40 });
    if (o.helmet) G.ellipse(ctx, hd.x - 2, hd.y - 22, 30, 14, { fill: o.helmet, lw: 4, seed: seed + 41 });

    // carried object: drawn above the head, wobbling with effort
    if (o.carry) {
      ctx.save();
      ctx.translate(hd.x - 20, hd.y - 40 - (o.carrySize || 40) + bob * 0.5);
      ctx.rotate(Math.sin(t * 5 + seed) * 0.05 * (1 + strain));
      o.carry(ctx);
      ctx.restore();
    }
    ctx.restore();

    if (o.tag) G.text(ctx, o.tag, o.x + f * 10 * s, o.y - 200 * s - (o.carry ? (o.carrySize || 40) * s : 0), { size: Math.max(28, 34 * s), fam: 'Patrick Hand', weight: 400, color: '#2A2320', align: 'center' });
  }

  globalThis.Ant = { ant, INK };
})();
