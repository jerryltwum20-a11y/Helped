// Coordinates are in the director's 1920 x 1080 frame. All cues are shot-local.
(function () {
  const scene =
    (chapter) =>
    (c, t, { si: i, lt, u }) => {
      const k = chapter * 5 + i,
        { sin, cos, PI } = Math,
        a = 2 * PI * u,
        b = sin(t * 5),
        cue = (start, end) => U.ease.inOutQuad(U.clamp((u - start) / (end - start))),
        q = cue(0.32, 0.72),
        walk = lt * 1.6,
        ink = "#302738",
        gold = "#FFC348",
        cream = "#FFF6D9",
        green = "#78AE56",
        brown = "#956043",
        blue = "#79D4EF",
        red = "#DF5741";
      const times = (n, f) => {
          for (let j = 0; j < n; j++) f(j);
        },
        E = (x, y, r, h, fill, lw = 4) => G.ellipse(c, x, y, r, h, { fill, lw }),
        L = (p, color = ink, lw = 6) => G.line(c, p, { color, lw }),
        P = (p, fill) => G.poly(c, p, { fill, lw: 5 }),
        R = (x, y, w, h, fill, r = 18) => G.rrect(c, x, y, w, h, r, { fill, lw: 5 }),
        text = (s, x, y, size = 60) =>
          G.text(c, String(s), x, y, { size, color: ink, fam: "Patrick Hand", align: "center" }),
        star = (x, y, r = 32) => G.star(c, x, y, r, { fill: gold }),
        at = (x, y, s, f, rot = 0) => {
          c.save();
          c.translate(x, y);
          c.rotate(rot);
          c.scale(s, s);
          f();
          c.restore();
        },
        dot = (x, y, r, color) => {
          c.fillStyle = color;
          c.beginPath();
          c.arc(x, y, r, 0, 7);
          c.fill();
        },
        arrow = (x, y, r = 0) =>
          at(
            x,
            y,
            1,
            () =>
              P(
                [
                  [-95, -16],
                  [25, -16],
                  [25, -50],
                  [105, 0],
                  [25, 50],
                  [25, 16],
                  [-95, 16],
                ],
                gold,
              ),
            r,
          );
      function ant(x, y, s, o) {
        Ant.ant(c, { x, y, s, seed: 7, antWave: 1, ...o });
      }
      const pip = (x, y = 855, o = {}) => {
          if (i === 0 && o.carry) text("Pip", x, y - 345 * (o.s || 1), 42);
          ant(x, y, 1.55, {
            color: "#B5462F",
            helmet: "#3E7CC4",
            tag: i === 0 && !o.carry ? "Pip" : null,
            ...o,
          });
        },
        worker = (x, y = 850, o = {}) => ant(x, y, 1, { color: "#714555", walk, ...o }),
        move = { walk },
        strain = { strain: 1, eyes: "focus", mouth: "flat", walk: lt * 2.8, sx: 1 + b * 0.04 },
        wow = { eyes: "wide", mouth: "o" },
        happy = { eyes: "happy", mouth: "grin" },
        asleep = { eyes: "closed", sy: 0.67, mouth: "o" };
      function dotAnt(x, y = 855, o = {}) {
        const h = {
          s: 1.35,
          facing: -1,
          color: "#3C6E9E",
          tag: [3, 5, 12, 16, 20, 25, 32, 35, 40, 45, 50, 56].includes(k) ? "Dot" : null,
          ...o,
        };
        ant(x, y, h.s, h);
        at(x, y, h.s, () => {
          c.scale(h.facing * (h.sx || 1), h.sy || 1);
          c.rotate((h.rot || 0) * h.facing);
          dot(
            49,
            -112 - (!Number.isFinite(h.walk) ? sin(t * 2 + 7) * 1.5 : 6 * Math.abs(sin(h.walk * 2 * PI))),
            6,
            red,
          );
        });
      }
      const egg = (x = 0, y = 0, s = 1) => E(x, y, 32 * s, 43 * s, cream),
        seed = () => E(0, 0, 55, 28, "#D6954D"),
        twig = (x, y, r = 0) =>
          at(
            x,
            y,
            1,
            () => {
              L(
                [
                  [-390, 8],
                  [120, -5],
                  [365, 10],
                ],
                ink,
                48,
              );
              L(
                [
                  [-390, 8],
                  [120, -5],
                  [365, 10],
                ],
                brown,
                37,
              );
              L(
                [
                  [145, 0],
                  [240, -84],
                ],
                brown,
                22,
              );
            },
            r,
          );
      function leaf(x, y, s = 1, r = 0) {
        at(
          x,
          y,
          s,
          () => {
            P(
              [
                [-430, 30],
                [-260, -104],
                [0, -165],
                [260, -130],
                [440, 12],
                [180, 42],
                [-100, 35],
              ],
              green,
            );
            L(
              [
                [-460, 48],
                [-160, -50],
                [110, -73],
                [407, 4],
              ],
              "#396A44",
              9,
            );
            times(5, (j) =>
              L(
                [
                  [-200 + 100 * j, -52],
                  [-135 + j * 100, -116 + 6 * (j - 2) ** 2],
                ],
                "#396A44",
                5,
              ),
            );
          },
          r,
        );
      }
      function crumb(x = 0, y = 0, s = 1) {
        at(x, y, s, () => {
          P(
            [
              [-180, 100],
              [-196, -24],
              [-95, -139],
              [-22, -119],
              [38, -158],
              [160, -79],
              [145, -29],
              [202, 17],
              [165, 107],
            ],
            gold,
          );
          times(8, (j) => dot(((j % 4) - 1.5) * 65 + 14 * sin(j), j < 4 ? -40 : 51, 10 + j, "#B96B31"));
          L(
            [
              [-159, -19],
              [-88, -102],
              [-14, -82],
            ],
            cream,
            12,
          );
        });
      }
      const load = { carry: () => crumb(0, 0, 0.38), carrySize: 62 },
        eggs = { carry: () => egg(), carrySize: 58 };
      function clock(x, y) {
        E(x, y, 112, 112, cream);
        times(12, (j) => dot(x + 92 * sin((j * PI) / 6), y - 92 * cos((j * PI) / 6), 5, ink));
        L([
          [x, y + 59],
          [x, y],
          [x + 80 * sin(4 * a), y - 80 * cos(4 * a)],
        ]);
      }
      function mushroom(x) {
        R(x - 55, 494, 110, 355, cream, 42);
        E(x, 472, 229, 114, red);
        times(4, (j) => E(x - 140 + j * 90, 451 + 25 * sin(j * 3.8), 24, 19, cream));
      }
      function scent(x, y, w, n = 27, amp = 40) {
        times(n, (j) => {
          const f = j / n,
            Y = y + amp * sin(f * 7);
          dot(x + w * f, Y, 18, "#FFE15B66");
          dot(x + w * f, Y, 9, "#FFF16B");
        });
      }
      function hill(x, y) {
        P(
          [
            [x - 470, y],
            [x - 259, y - 93],
            [x - 134, y - 192],
            [x + 135, y - 193],
            [x + 395, y],
          ],
          brown,
        );
        E(x, y - 40, 123, 64, ink);
      }
      function sky(dark = false) {
        const g = c.createLinearGradient(0, 0, 0, 900);
        g.addColorStop(
          0,
          dark ? "#202347" : chapter === 7 ? "#627C92" : chapter === 9 ? "#F7A374" : "#83D4DF",
        );
        g.addColorStop(1, dark ? "#8172A5" : "#FFF2C3");
        c.fillStyle = g;
        c.fillRect(0, 0, G.W, G.H);
        if (dark)
          times(44, (j) => dot(U.hash(j, 6) * 1920, U.hash(j, 8) * 610, 2 + 2 * (1 + sin(t + j)), cream));
        E(1450, k === 0 ? 625 - 390 * cue(0, 0.23) : k === 49 ? 674 : 218, 109, 109, dark ? cream : gold);
        P(
          [
            [-50, 705],
            [458, 558],
            [1123, 677],
            [1590, 539],
            [1980, 622],
            [1980, 962],
            [-50, 962],
          ],
          dark ? "#47536A" : "#95BE69",
        );
        if (!dark)
          times(6, (j) => {
            const x = [45, 160, 305, 1612, 1800, 1870][j],
              d = j < 3 ? 1 : -1;
            P(
              [
                [x - 48, 865],
                [x + d * 33, 476],
                [x + d * (150 + 29 * sin(t + j)), 80 + (j % 3) * 134],
                [x + 56, 848],
              ],
              j % 2 ? green : "#457F56",
            );
          });
        R(-55, 848, 2040, 400, dark ? "#485064" : "#CB915B");
      }
      function cave() {
        c.fillStyle = chapter === 11 ? "#53374A" : "#90503C";
        c.fillRect(0, 0, G.W, G.H);
        times(15, (j) => dot(1920 * U.hash(j, 2), 1080 * U.hash(j, 3), 10 + 23 * U.hash(j, 1), "#40203542"));
        R(-90, 452, 2100, 410, "#D99060", 110);
        E(960, 528, 880, 420, chapter === 11 ? "#D49277" : "#F2BE83");
        R(-60, 856, 2040, 360, "#B77451");
      }
      function bench() {
        [485, 1450].forEach((x) => R(x, 320, 122, 510, brown));
        R(220, 257, 1510, 111, "#B67A52");
      }
      function colony() {
        times(18, (j) => {
          const x = 155 + 320 * (j % 6),
            y = 195 + 237 * Math.floor(j / 6);
          if (j % 6 !== 5)
            L(
              [
                [x, y],
                [x + 320, y],
              ],
              brown,
              65,
            );
          E(x, y, 143, 90, "#E7A875");
          at(x + 36 * sin(t + j), y, 1, () => {
            L([
              [-32, 25],
              [-5, 0],
              [25, 25],
            ]);
            dot(-24, 0, 18, ink);
            dot(0, 0, 10, ink);
            dot(19, -13, 14, ink);
            if (j % 3 === 0) egg(20, -45, 0.44);
          });
        });
      }
      const underground = k < 15 || (k >= 51 && k <= 54) || k >= 56;
      if (underground) cave();
      else sky(k === 55);
      const queen = (x = 970, y = 820) =>
        ant(x, y, 1.85, { crown: true, color: "#8E3B2A", facing: -1, sx: 1.32, eyes: "happy" });
      const larva = (x, y) =>
        times(5, (j) =>
          E(x + j * 49, y - 9 * (j - 2) ** 2, 44, 48, j < 4 && k === 54 && q > 0.5 ? gold : cream),
        );
      switch (k) {
        case 0: {
          const v = cue(0.2, 0.79);
          c.save();
          c.translate(0, -1510 * v);
          sky();
          hill(925, 850);
          R(-60, 878, 2040, 1700, brown);
          L(
            [
              [920, 806],
              [920, 1030],
              [646, 1240],
              [1160, 1490],
              [960, 2060],
            ],
            "#F2BE83",
            174,
          );
          E(960, 2070, 718, 342, "#F2BE83");
          pip(951, 2325, asleep);
          text("z Z", 1190, 2100 + 14 * b);
          c.restore();
          break;
        }
        case 1:
          clock(951, 283);
          worker(530, 830, { ...wow, facing: -1 });
          worker(1380, 820, wow);
          worker(962, 547, wow);
          times(6, (j) => {
            const d = j % 2 ? 1 : -1;
            L(
              [
                [940, 738],
                [940 + d * (164 + 50 * b), 703],
                [940 + d * (320 + 45 * b), 803 - 113 * Math.floor(j / 2)],
              ],
              ink,
              10,
            );
          });
          pip(940, 846, { ...happy, sx: 1.5 + 0.2 * b, sy: 1.15 });
          break;
        case 2:
          at(960, 535, 1.9 - 0.9 * u, () => {
            c.translate(-960, -535);
            colony();
          });
          worker(280 + 800 * u, 850, eggs);
          worker(1550, 850, { rot: 0.27 });
          pip(1200, 850, { s: 0.91 });
          break;
        case 3:
          pip(790, 836, { antWave: 2 });
          dotAnt(1500 - 410 * q, 836, { walk: q < 1 ? walk : NaN });
          if (q > 0.6) {
            star(935, 480 + 15 * b);
            G.heart(c, 1005, 401, 36);
          }
          break;
        case 4:
          dotAnt(530 + 965 * u, 546, { ...move, facing: 1 });
          pip(849, 856, { ...strain, carry: () => E(0, 0, 147, 139, "#91847B"), carrySize: 147 });
          break;
        case 5:
          queen(1260);
          worker(1580, 830, eggs);
          worker(965, 766);
          pip(180 + 430 * u, 858, move);
          dotAnt(370 + 432 * u, 853, { ...move, facing: 1 });
          break;
        case 6:
          if (u < 0.56) {
            E(1030, 500, 432, 360, cream);
            R(843, 242, 386, 491, red, 85);
            R(792, 639, 505, 104, gold);
            queen(1030, 650);
          } else {
            queen();
            times(5, (j) => egg(1240 + 78 * j, 793, 0.9));
            star(1230, 323, 55 * (1 - q) + 4);
          }
          pip(437, 838, wow);
          break;
        case 7:
          queen(635);
          times(4, (j) => worker(910 + ((j * 220 + lt * 105) % 880), 856, eggs));
          R(814, 209, 282, 122, cream);
          text(Math.floor(1260 * u), 955, 302, 83);
          break;
        case 8:
          queen();
          worker(655, 789, { antWave: 2 });
          worker(1260, 753, { facing: -1 });
          worker(1320 + 408 * u, 845, eggs);
          pip(344, 850, { ...happy, antWave: 3 });
          break;
        case 9:
          pip(729, 853, { ...strain, ...eggs });
          dotAnt(1230, 853, happy);
          times(4, (j) =>
            egg(785 + 398 * q + (j + 1) * 10 * b, 481 - 91 * j + 114 * q - 90 * sin(q * PI), 1.06),
          );
          break;
        case 10:
          times(4, (j) => {
            let x = 401 + 373 * j;
            L(
              [
                [960, 735],
                [x, 309],
              ],
              brown,
              112,
            );
            E(x, 299, 143, 126, cream);
          });
          L(
            [
              [362, 199],
              [432, 355],
            ],
            brown,
            16,
          );
          P(
            [
              [372, 319],
              [461, 282],
              [459, 378],
            ],
            "#789599",
          );
          worker(774, 361, { s: 0.65 });
          P(
            [
              [1089, 243],
              [1208, 243],
              [1192, 330],
              [1148, 379],
              [1104, 330],
            ],
            blue,
          );
          crumb(1520, 300, 0.5);
          pip(680 + 437 * u, 850, move);
          break;
        case 11:
          larva(1032, 804);
          times(3, (j) => egg(1310 + j * 77, 805));
          pip(881 - 347 * sin(PI * q), 841, {
            s: 1.08,
            ...(u < 0.32 ? { rot: 0.31 } : u < 0.72 ? { ...move, ...eggs } : asleep),
          });
          break;
        case 12:
          dotAnt(479 + 204 * q, 839, { ...move, facing: 1 });
          pip(879);
          worker(1490 - 370 * q, 839, { facing: -1, carry: seed, s: 1.21 });
          if (q > 0.5) crumb(984, 343, 0.66);
          break;
        case 13:
          L(
            [
              [1377, 759],
              [1844, 278],
            ],
            brown,
            205,
          );
          arrow(1577, 508, -0.8);
          pip(672, 850, happy);
          times(2, (j) =>
            L(
              [
                [650, 750],
                [551 + j * 245, 641],
                [487 + j * 355, 520 + 22 * b],
              ],
              ink,
              11,
            ),
          );
          dotAnt(1150, 847, { sy: 0.82 + 0.19 * b, sx: 1.23 });
          break;
        case 14:
          L(
            [
              [923, 763],
              [1022, 908],
            ],
            cream,
            10,
          );
          pip(610 + 130 * u, 849, { ...strain, carry: () => twig(0, 0), carrySize: 88 });
          dotAnt(983 + 740 * q, 854, { ...move, facing: 1 });
          break;
        case 15:
          hill(556, 852);
          P(
            [
              [1060, 860],
              [1060, 441 + 356 * q],
              [1280, 45 + 308 * q],
              [1480, -440 + 588 * q],
              [1290, 850],
            ],
            green,
          );
          L(
            [
              [1167, 834],
              [1227, 452 + 296 * q],
              [1440, -364 + 572 * q],
            ],
            "#41784D",
            12,
          );
          pip(581 + 321 * u, 816 + 37 * u, { ...wow, walk, look: -1, rot: -0.21 });
          break;
        case 16:
          dotAnt(360, 842, { ...happy, facing: 1, sy: 1 + 0.08 * b });
          pip(791, 832, wow);
          E(1268, 566, 295, 288, "#98E6F1CA");
          E(1290, 577, 149 + 45 * b, 133 - 45 * b, red);
          E(1280, 486, 141, 31, "#3E7CC4");
          [1214, 1320].forEach((x) => {
            E(x, 562, 40, 51, cream);
            dot(x - 11, 567, 15, ink);
          });
          E(1268, 646, 34, 20, ink);
          E(1425, 397, 54, 30, cream);
          break;
        case 17: {
          const stomp = cue(0.1, 0.42),
            shock = cue(0.4, 0.56);
          E(1360, 852, 463, 49, brown);
          times(8, (j) =>
            L(
              [
                [1010 + 90 * j, 836],
                [1053 + 90 * j, 868],
              ],
              ink,
              11,
            ),
          );
          at(1350, -105 + stomp * 905 - 1000 * cue(0.6, 0.93), 1, () => {
            R(-457, -314, 920, 303, "#4387AE", 121);
            R(5, -560, 455, 409, "#4387AE", 63);
            times(4, (j) =>
              L(
                [
                  [-265 + j * 79, -298],
                  [-217 + j * 79, -210],
                ],
                cream,
                23,
              ),
            );
            R(-471, -66, 945, 105, cream);
          });
          pip(738 - 243 * shock, 850 - 125 * sin(PI * shock), { ...wow, rot: -shock * 0.68 });
          dotAnt(396 - 190 * shock, 856 - 98 * sin(PI * shock), { ...wow, facing: 1, rot: -shock * 0.54 });
          break;
        }
        case 18:
          pip(520, 839, { carry: seed, ...happy });
          L(
            [
              [968, 210],
              [968, 846],
            ],
            cream,
            9,
          );
          at(
            1374,
            717,
            1,
            () => {
              E(0, -139, 47, 48, cream);
              L(
                [
                  [-89, 116],
                  [0, 9],
                  [91, 116],
                ],
                ink,
                15,
              );
              L(
                [
                  [0, 9],
                  [0, -93],
                  [-120, -205],
                ],
                ink,
                15,
              );
              L(
                [
                  [0, -93],
                  [120, -205],
                ],
                ink,
                15,
              );
              times(3, (j) => {
                let y = -282 - 117 * j;
                R(-137, y, 274, 70, red);
                R(-74, y - 46, 148, 55, blue);
                [-78, 78].forEach((x) => dot(x, y + 69, 23, ink));
              });
            },
            0.045 * b,
          );
          break;
        case 19:
          pip(331 + 390 * q, 852, q > 0.75 ? strain : move);
          L(
            [
              [1083, 307],
              [1162, 126],
            ],
            brown,
            27,
          );
          leaf(1294, 185, 0.32, -0.3);
          E(1115, 541 - 7 * q * b, 367, 321, red);
          E(959, 374, 61, 40, "#FFAC84");
          dotAnt(1680);
          R(1497, 244, 57, 598, gold);
          times(15, (j) =>
            L(
              [
                [1500, 270 + 38 * j],
                [1520 + (j % 2) * 19, 270 + 38 * j],
              ],
              ink,
              4,
            ),
          );
          break;
        case 20:
          E(1267, 675, 160, 98, "#A79988");
          scent(675, 827, 1110 * q);
          pip(332, 838, wow);
          dotAnt(602, 851, { facing: 1, rot: 0.54, sy: 0.74 });
          break;
        case 21:
          scent(310, 825, 1290 * u);
          worker(310 + 1290 * u, 813, { rot: -0.17 * b, sy: 0.9 + 0.1 * b });
          pip(286 + 705 * u, 863, { walk, rot: 0.44, sy: 0.78 });
          break;
        case 22: {
          let x = 311 + 1283 * u,
            y = 836 - 284 * sin(PI * u);
          E(946, 741, 239, 126, "#92847D");
          times(31, (j) => dot(311 + 42 * j, 836 - 284 * sin((PI * j) / 30), 10, gold));
          pip(x, y, move);
          arrow(x, y - 332, 2 * PI * cue(0, 0.45));
          break;
        }
        case 23:
          clock(1066, 240);
          scent(0, 795, 902);
          c.save();
          c.globalAlpha = 0.32;
          scent(840, 833, 1003, 15, 24);
          c.restore();
          L(
            [
              [826, 788],
              [1210, 531],
              [1910, 528],
            ],
            brown,
            94,
          );
          times(32, (j) => dot(838 + j * 33, 783 - Math.min(j * 22, 254), 10 + q * 5, gold));
          times(3, (j) => worker(1178 + ((j * 208 + lt * 88) % 636), 531, { s: 0.88 }));
          pip(390 + 446 * u, 836, move);
          break;
        case 24: {
          let r = 4 * PI * cue(0, 0.81),
            x = 889 + 376 * cos(r),
            y = 728 + 125 * sin(r);
          times(37, (j) => dot(889 + 376 * cos(j * 0.17), 728 + 125 * sin(j * 0.17), 11, gold));
          const run = () => pip(x, y, { walk, facing: sin(r) > 0 ? -1 : 1, s: 1.2 });
          if (y < 728) run();
          mushroom(889);
          if (y >= 728) run();
          dotAnt(1560 - 487 * cue(0.8, 1), 848, { facing: u > 0.84 ? 1 : -1 });
          crumb(1634, 435, 0.36);
          if (u > 0.81) arrow(1454, 519, -0.52);
          break;
        }
        case 25:
          bench();
          G.rays(c, 955, 608, {
            n: 16,
            r0: 298,
            r1: 386 + 15 * b,
            color: gold,
            lw: 9,
            alpha: 0.86,
            spin: t * 0.1,
          });
          crumb(960, 666, 1.56);
          star(720, 463, 42 + 12 * b);
          star(1224, 588);
          pip(323, 854, wow);
          dotAnt(1605, 853, wow);
          break;
        case 26: {
          const run = () => pip(903 - 456 * cos(a), 727 + 122 * sin(a), { walk, facing: u < 0.5 ? 1 : -1 });
          if (u > 0.5) run();
          crumb(908, 676, 1.56);
          if (u <= 0.5) run();
          dotAnt(1370 + 230 * q, 850, q > 0.4 ? { ...load, ...move, facing: 1 } : {});
          break;
        }
        case 27:
          R(578, 194, 729, 73, cream);
          R(587, 202, 22 + 41 * q, 56, green);
          times(3, (j) =>
            L(
              [
                [318, 858 + j * 15],
                [700, 858 + j * 15],
              ],
              brown,
              8,
            ),
          );
          pip(654 - 16 * q, 849, strain);
          crumb(1104 - 16 * q, 661, 1.72);
          break;
        case 28:
          scent(0, 821, 822);
          worker(116 + 233 * u);
          worker(437 + 164 * u);
          crumb(984, 690, 1.38);
          pip(904, 505, { s: 1.16, ...happy });
          L(
            [
              [1031, 421],
              [1031, 148],
            ],
            brown,
            10,
          );
          leaf(1144, 203, 0.28, b * 0.12);
          dotAnt(1520, 848, happy);
          times(2, (j) =>
            L(
              [
                [1480, 786],
                [1363, 712 + j * 67],
                [1328, 745 + (j - 0.5) * (36 + 34 * b)],
              ],
              ink,
              9,
            ),
          );
          break;
        case 29:
          E(1535, 474, 320, 218, ink);
          times(8, (j) => dot(1351 + j * 52, 477 + 36 * cos(j), 21, "#090613"));
          scent(488, 803, 855 * u);
          pip(552 + 747 * u, 840, move);
          worker(254, 836);
          worker(956, 845, { facing: -1 });
          times(4, (j) => crumb(623 + q * (j - 1.5) * 142, 770 - 54 * (j % 2), 0.49));
          break;
      }
      function spider(x, y, s) {
        at(x, y, s, () => {
          times(8, (j) => {
            let d = j < 4 ? -1 : 1,
              m = j % 4;
            L(
              [
                [0, -118],
                [d * (161 + 31 * m), -301 + m * 48],
                [d * (325 + 39 * m), -15 + 14 * sin(t * 10 + j)],
              ],
              ink,
              17,
            );
          });
          E(-103, -199, 172, 150, "#48354E");
          E(52, -153, 172, 146, "#674865");
          times(8, (j) => {
            let X = j < 2 ? j * 121 : -83 + (j - 2) * 54,
              Y = j < 2 ? -136 : -236 + 7 * (j - 4) ** 2,
              r = j < 2 ? 61 : 20;
            E(X, Y, r, r, cream);
            dot(X + 6, Y + 3, r * 0.69, ink);
            dot(X, Y - 6, r * 0.18, cream);
          });
          L(
            [
              [28, -52],
              [59, -71],
              [91, -52],
            ],
            cream,
            7,
          );
        });
      }
      const drop = (x, y, s = 1) =>
        at(x, y, s, () => {
          P(
            [
              [-50, 0],
              [0, -124],
              [50, 0],
            ],
            blue,
          );
          E(0, 0, 50, 50, blue);
          dot(-18, -15, 10, cream);
        });
      if (chapter === 6) {
        if (i >= 3) {
          R(1398, 95, 593, 778, "#856150", 110);
          P(
            [
              [1398, 843],
              [1488, 538],
              [1603, 606],
              [1930, 499],
              [1940, 844],
            ],
            "#493543",
          );
        }
        switch (i) {
          case 0:
            leaf(510, 471, 1.15, -0.23);
            spider(306 + 276 * q, 831, 0.66 + 0.36 * q);
            pip(1144 + 244 * u, 843, { ...load, ...strain });
            break;
          case 1:
            spider(536, 846, 1.09 - 0.21 * q);
            times(22, (j) => dot(590 + j * 38, 597 - 367 * sin((j * PI) / 21), 9, cream));
            pip(1398, 841, { ...load, ...wow, facing: q > 0.5 ? -1 : 1 });
            break;
          case 2:
            spider(420 + 691 * q, 853 - 439 * sin(PI * q), 0.89);
            worker(250 - 320 * q, 849, { facing: -1 });
            pip(1111 + 659 * cue(0.19, 0.67), 851, { walk: walk * 2, ...wow });
            dotAnt(1485 + 313 * q, 633, { ...wow, s: 1.1 });
            times(8, (j) => star(1340 + 153 * cos(j), 413 + 157 * sin(j), 19 + 7 * b));
            break;
          case 3:
            spider(243, 830, 0.61);
            crumb(626 + 385 * Math.min(u, 0.48), 741, 1.04);
            pip(939 + 385 * u + 453 * q, 844, u < 0.48 ? strain : { walk: walk * 2, ...wow, s: 1.16 });
            dotAnt(1605 + 198 * q, 836, { s: 1.03 });
            arrow(934, 450, 2.1);
            break;
          case 4:
            spider(953 - 780 * q, 842, 0.92);
            pip(1532, 839, { s: 1.08, ...happy });
            dotAnt(1685, 839, { s: 1.05, ...happy });
            G.heart(c, 1606, 611, 39);
            drop(1335, -200 + 996 * cue(0.63, 0.92), 1.48);
            if (u > 0.89) times(9, (j) => dot(1335 + 229 * cos(j), 807 - 136 * Math.abs(sin(j)), 15, blue));
            break;
        }
      }
      if (chapter === 7 || chapter === 8) {
        const bridge = chapter === 8,
          waterY = bridge ? 804 + u * 22 + (i === 4 ? 106 * q : 0) : k === 36 ? 898 - 231 * q : 760;
        c.strokeStyle = "#E6F9FF99";
        c.lineWidth = 5;
        c.beginPath();
        times(bridge ? 23 : 102, (j) => {
          let x = U.hash(j, 8) * 2060,
            y = (1100 * U.hash(j, 3) + t * (721 + U.hash(j, 5) * 292)) % 1130;
          c.moveTo(x, y);
          c.lineTo(x - 22, y + 59);
        });
        c.stroke();
        if (!bridge) times(6, (j) => E(120 + j * 340, 30 + 41 * cos(j + t), 282, 132, "#59667C"));
        if (k === 35) {
          times(4, (j) => drop(183 + 530 * j, ((t * 0.65 + j * 0.39) % 1) * 970, 0.93));
          pip(799, 848, wow);
          dotAnt(1122, 850, wow);
          leaf(949, 454, 1.27, 0.06 * b);
          return;
        }
        if (k === 36) {
          scent(42, 811, 1824);
          times(4, (j) => E(220 + 485 * j, 877, 80 + 224 * q, 53, blue));
        }
        const wave = Array.from({ length: 26 }, (_, j) => [j * 80 - 36, waterY + 24 * sin(t * 5 + j)]);
        P([...wave, [1980, 1160], [-60, 1160]], "#439FD1");
        L(wave, cream, 10);
        times(12, (j) => {
          let x = ((j * 427 + t * 351) % 2120) - 160,
            y = waterY + 58 + (j % 4) * 64;
          L(
            [
              [x, y],
              [x + 78, y - 7],
              [x + 128, y],
            ],
            blue,
            7,
          );
        });
        if (k === 36) {
          times(3, (j) => twig(((j * 807 + t * 253) % 2620) - 350, waterY + 72 + j * 43, 0.18 * sin(t + j)));
          return;
        }
        const edge = k === 38 ? 798 - 264 * u : 600;
        R(-140, 667, edge + 140, 506, brown, 64);
        R(1920 - edge, 667, edge + 155, 506, brown, 64);
        L(
          [
            [0, 671],
            [edge - 34, 671],
          ],
          green,
          20,
        );
        L(
          [
            [1950 - edge, 671],
            [1910, 671],
          ],
          green,
          20,
        );
        if (k === 37) {
          pip(523 - 139 * q, 656, { rot: 0.39, ...wow });
          dotAnt(232 - 87 * q, 665, { facing: 1 });
          times(3, (j) => crumb(630 + 539 * u + j * 168, waterY + 31 * b - j * 16, 0.38 + 0.16 * j));
          return;
        }
        if (k === 38 || k === 39) {
          worker(1512, 660, { facing: -1, antWave: 3 });
          worker(1742, 663, { facing: -1 });
          worker(155, 648);
          pip(441, 665, k === 39 ? strain : wow);
          if (k === 39) {
            twig(878 - 480 * q, 535 + 87 * q, 0.22 - 0.74 * q);
            dotAnt(260, 664, { facing: 1, s: 1 });
          }
          return;
        }
        L(
          [
            [101, 201],
            [147, 467],
            [393, 588],
            [533, 594],
          ],
          green,
          27,
        );
        const count = [2, 2 + Math.floor(u * 2.99), 4, 4, 4 - Math.floor(q * 4)][i];
        if (i < 4 || q < 0.85)
          dotAnt(494 + (i === 4 ? 866 * cue(0.36, 0.67) : 0), 657, { facing: -1, s: 1.04, eyes: "focus" });
        times(count, (j) => {
          let x = 662 + j * 154 + (i === 4 ? 620 * q : 0),
            y = 678 + 34 * sin(j);
          L(
            [
              [x - 116, y - 85],
              [x - 56, y - 62],
            ],
            ink,
            10,
          );
          if (j === 3 && i === 4) return;
          if (j === 3 && i >= 2 && i <= 3) {
            pip(x, y, { s: 1.06, ...strain, sx: 1.24 });
            L(
              [
                [x + 54, y - 67],
                [x + 120 + 77 * (i === 2 ? q : 1), 598],
              ],
              ink,
              10,
            );
          } else worker(x, y, { s: 0.88, walk: NaN, eyes: "focus" });
        });
        if (i !== 4 || q < 0.85) {
          worker(1400 + (i === 4 ? 380 * q : 0), 660, { facing: -1, walk: NaN });
          L(
            [
              [1348, 601],
              [1283, 595],
            ],
            ink,
            10,
          );
        }
        if (i < 2)
          pip(274 + (i === 1 ? 850 * cue(0.68, 1) : 0), 658 - (i === 1 ? 190 * sin(PI * cue(0.68, 1)) : 0), {
            s: 1.17,
            ...wow,
          });
        if (i === 3) worker(346 + 1242 * u, 493 + 37 * sin(u * PI), { ...load, s: 0.88 });
        if (i === 4) {
          pip(1130 + 518 * q, 664, { ...happy, facing: -1, sy: 1 + 0.12 * b });
          if (q >= 0.85) {
            dotAnt(1360, 649, { ...happy, facing: 1 });
            star(1497, 367, 45 + 14 * b);
          }
        }
        return;
      }
      function team(x, y, spread = 0) {
        times(6, (j) => {
          const X = x + (j - 2.5) * (184 + spread);
          if (j === 2) pip(X, y, { ...move, s: 1.02 });
          else if (j === 3) dotAnt(X, y, { ...move, s: 1, facing: 1 });
          else worker(X, y, { s: 0.87, facing: spread > 9 && j < 2 ? -1 : 1 });
        });
        crumb(x, y - 393 + 6 * b, 2.37);
      }
      switch (k) {
        case 45:
          L(
            [
              [1175, 840],
              [1232, 420],
              [1442, 74],
            ],
            green,
            53,
          );
          crumb(963, 694, 1.38);
          worker(136 + 94 * u);
          worker(1760 - 105 * u, 829, { facing: -1 });
          pip(415 + 118 * u, 852, move);
          dotAnt(1518 - 124 * u, 851, move);
          break;
        case 46:
          crumb(1134, 664, 1.64);
          pip(697, 850, u < 0.39 ? strain : { ...happy, antWave: 3 });
          dotAnt(1688, 845, wow);
          times(5, (j) => worker(55 + j * 113 - 666 * (1 - q), 870 - (j % 2) * 155, { s: 0.65 }));
          break;
        case 47:
          team(743 + 507 * q, 841, 24 * (1 - q));
          break;
        case 48:
          mushroom(356);
          E(1115, 829, 516, 78, brown);
          times(7, (j) =>
            L(
              [
                [764 + 117 * j, 791],
                [832 + 117 * j, 872],
              ],
              ink,
              14,
            ),
          );
          scent(0, 874, 508 + 858 * u);
          team(545 + 815 * u, 811);
          break;
        case 49:
          hill(1510, 865);
          team(574 + 355 * q, 852);
          text("?", 1398, 521 + 14 * b, 106);
          break;
        case 50:
          hill(1435, 858);
          times(4, (j) => crumb(201 + 149 * j, 765 + 31 * sin(j), 0.48));
          worker(379 + 474 * u, 847, load);
          pip(814 + 629 * u, 847 - 49 * q, { ...load, ...move, s: 1.14, sy: 1 - 0.29 * q });
          dotAnt(1750, 839, happy);
          break;
        case 51:
          times(3, (j) => {
            E(485 + j * 471, 326, 199, 144, "#D99365");
            worker(413 + j * 471 + 151 * u, 414, { ...load, s: 0.84 });
          });
          crumb(1200, 744, 0.94);
          pip(766, 838, { rot: 0.19, mouth: "o" });
          E(914, 752, 39 - 25 * q, 42 - 28 * q, gold);
          break;
        case 52:
          c.save();
          c.globalAlpha = 0.66;
          pip(957, 839, { s: 3.24 });
          c.restore();
          E(785, 646, 69 + 8 * b, 49, gold);
          text("crop", 661, 337, 81);
          arrow(747, 462, 1.33);
          arrow(1039, 667, 0.46);
          E(1160, 735, 34, 24, red);
          break;
        case 53:
          text("trophallaxis", 960, 338, 115);
          pip(803, 820, { s: 2, mouth: "o" });
          worker(1117, 820, { s: 2, mouth: "o", facing: -1, walk: NaN });
          dot(936 + 49 * q, 665, 17, gold);
          break;
        case 54:
          times(6, (j) => egg(652 + j * 114, 413 + 20 * sin(t + j)));
          worker(755, 831, { s: 1.31, rot: 0.25, walk: NaN });
          larva(956, 805);
          dot(891 + 63 * q, 758, 15, gold);
          pip(382, 855, happy);
          dotAnt(1499, 854, happy);
          break;
        case 55:
          at(964, 687, 1 - 0.32 * u, () => {
            c.translate(-960, -687);
            bench();
            hill(540, 849);
            crumb(1268, 806, 0.33);
            pip(842, 847, { s: 0.86, ...asleep });
          });
          break;
        case 56:
          times(3, (j) => {
            let x = 481 + j * 465;
            E(x, 351, 210, 152, "#AE6759");
            worker(x, 453, j === 0 ? asleep : j === 1 ? eggs : { rot: 0.32 });
          });
          pip(442 + 552 * u, 847, move);
          dotAnt(827 + 544 * u, 844, { ...move, facing: 1 });
          break;
        case 57:
          R(548, 186, 821, 255, cream, 41);
          ["Pip", "Dot"].forEach((name, j) => {
            const x = 760 + 400 * j;
            text(name, x, 409);
            E(x, 267, 61, 49, gold);
            L(
              [
                [x, 304],
                [x, 342],
              ],
              brown,
              14,
            );
            L(
              [
                [x - 49, 343],
                [x + 49, 343],
              ],
              brown,
              10,
            );
            star(x, 266, 26 + 5 * b);
          });
          pip(688, 850, happy);
          dotAnt(1211, 849, happy);
          crumb(1086 - 224 * q, 701 - 91 * sin(q * PI), 0.22);
          break;
        case 58:
          pip(683, 851, q < 0.7 ? strain : happy);
          dotAnt(1653 - 462 * q, 851, { ...move, ...happy });
          leaf(973, 704 - 264 * q, 1.21, 0.39 * (1 - q) + 0.03 * b);
          break;
        case 59: {
          const v = cue(0.27, 0.97);
          sky(true);
          hill(960, 856);
          at(960, 530 + 704 * v, 1 - 0.82 * v, () => {
            c.translate(-960, -530);
            R(-110, 0, 2140, 1230, "#754254", 84);
            colony();
            E(960, 616, 542, 254, "#D6926C");
            pip(819, 761, asleep);
            dotAnt(1104, 761, asleep);
            leaf(943, 803 + 4 * b, 0.88);
            text("z Z", 995, 507 + 15 * b);
          });
          break;
        }
      }
    };
  const [nest, queen, tunnel, outside, trail, crumb, spider, rain, bridge, fnReturn, feeding, night] =
    Array.from({ length: 12 }, (_, j) => scene(j));
  globalThis.SCENES = {
    nest,
    queen,
    tunnel,
    outside,
    trail,
    crumb,
    spider,
    rain,
    bridge,
    return: fnReturn,
    feeding,
    night,
  };
})();
