/** Native 16px tiles. Props are anchored at their floor contact, never baked into sprite frames. */
export const rooms = [
  {
    name: "Meeting",
    x: 0,
    y: 0,
    w: 13,
    h: 10,
    floor: "#b2aed8",
    accent: "#8568c6",
  },
  {
    name: "Studio",
    x: 13,
    y: 0,
    w: 14,
    h: 10,
    floor: "#e4b483",
    accent: "#cf695b",
  },
  {
    name: "Research",
    x: 27,
    y: 0,
    w: 13,
    h: 10,
    floor: "#a4c8d9",
    accent: "#377ea6",
  },
  {
    name: "Pantry",
    x: 0,
    y: 14,
    w: 15,
    h: 12,
    floor: "#abd1bd",
    accent: "#438c82",
  },
  {
    name: "Collaboration",
    x: 15,
    y: 14,
    w: 25,
    h: 12,
    floor: "#e6b68a",
    accent: "#bc625e",
  },
];
export function interior(c: CanvasRenderingContext2D) {
  const ink = "#322d4b",
    dark = "#4c496b",
    cream = "#fff0ce",
    white = "#fff9e9",
    wood = "#dc8957",
    mint = "#71e3cc";
  function r(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function box(x: number, y: number, w: number, h: number, color: string) {
    r(x, y, w, h, ink);
    r(x + 2, y + 2, w - 4, h - 4, color);
    r(x + 2, y + 2, w - 4, 2, "#ffffff55");
    r(x + 2, y + h - 5, w - 4, 3, "#34234733");
  }
  function rug(x: number, y: number, w: number, h: number, color: string) {
    r(x, y, w, h, color);
    r(x + 4, y + 4, w - 8, h - 8, "#fff1cfaa");
    r(x + 5, y + 5, w - 10, h - 10, color);
    for (let i = 9; i < w - 7; i += 7) {
      r(x + i, y + 1, 3, 1, cream);
      r(x + i, y + h - 2, 3, 1, cream);
    }
  }
  function plant(x: number, y: number) {
    r(x - 11, y - 2, 23, 4, "#37295441");
    box(x - 7, y - 14, 15, 14, cream);
    box(x - 9, y - 15, 19, 6, wood);
    for (const [dx, dy] of [
      [-9, -23],
      [8, -26],
      [0, -32],
      [-5, -18],
      [5, -19],
    ]) {
      r(x + dx - 4, y + dy, 9, 10, "#275766");
      r(x + dx - 6, y + dy + 2, 13, 5, "#275766");
      r(x + dx - 4, y + dy + 1, 8, 6, "#39947b");
      r(x + dx - 3, y + dy + 1, 5, 3, "#98dc83");
    }
  }
  function desk(x: number, y: number, w: number) {
    r(x + 2, y - 6, w, 9, "#38254a44");
    box(x + 2, y - 16, 7, 16, dark);
    box(x + w - 9, y - 16, 7, 16, dark);
    box(x, y - 29, w, 24, wood);
    r(x + 2, y - 26, w - 4, 14, "#ffca87");
    r(x + 5, y - 22, w - 11, 1, "#efae78");
  }
  // A side-on laptop faces its seat. All offsets use the same native pixels as the people.
  function station(x: number, dir: number, lab = false) {
    c.save();
    c.translate(x, 0);
    c.scale(dir, 1);
    const trim = lab ? "#75c4d6" : "#cf835e";
    r(-10, 110, 50, 5, "#34234b32");
    box(-11, 91, 13, 21, dark);
    box(-12, 83, 7, 20, trim);
    box(-9, 99, 18, 6, trim);
    box(10, 88, 29, 25, dark);
    box(12, 93, 24, 16, lab ? "#819ab6" : "#b06954");
    r(16, 96, 16, 2, ink);
    r(16, 102, 16, 2, ink);
    box(6, 80, 35, 13, lab ? "#bed3e2" : "#ffc581");
    box(8, 81, 23, 6, "#9a9eb8");
    r(12, 82, 12, 2, ink);
    r(13, 82, 7, 1, mint);
    for (let i = 0; i < 6; i++) {
      r(24 + i, 78 - i * 3, 7, 4, ink);
      r(25 + i, 78 - i * 3, 2, 3, mint);
      r(27 + i, 78 - i * 3, 3, 3, "#737495");
    }
    r(29, 62, 7, 2, ink);
    r(30, 70, 2, 3, white);
    if (lab) {
      box(33, 76, 6, 9, dark);
      r(35, 78, 2, 3, mint);
    } else cup(34, 83);
    c.restore();
  }
  function chair(x: number, y: number, color: string) {
    box(x - 10, y - 15, 21, 16, color);
    box(x - 11, y - 22, 23, 12, color);
    r(x - 6, y - 5, 13, 2, "#37295455");
  }
  function cup(x: number, y: number) {
    r(x + 5, y - 6, 4, 4, ink);
    box(x, y - 7, 8, 8, white);
    r(x + 2, y - 5, 4, 2, "#88494a");
  }
  function shelves(x: number, y: number, w: number) {
    box(x, y, w, 35, wood);
    for (let j = 0; j < 2; j++) {
      r(x + 3, y + 4 + 14 * j, w - 6, 12, dark);
      for (let i = 5; i < w - 7; i += 5) {
        const h = 7 + ((i + j) % 5);
        r(
          x + i,
          y + 16 + 14 * j - h,
          4,
          h,
          [mint, "#f79072", cream, "#8987ce", "#78a8d3"][(i / 5 + j) % 5],
        );
        r(x + i, y + 13 + 14 * j, 3, 1, "#fff6d880");
      }
    }
  }
  function windowPane(x: number, y: number, w: number) {
    if (y > 200) {
      box(x, y, w, 33, "#bdc9d3");
      // Glazed interior partition looking onto the central aisle.
      floor(x + 3, y + 3, w - 6, 26, "#d6c6bb");
      for (let i = 6; i < w - 10; i += 16) r(x + i, y + 13, 8, 2, "#ac927f");
      r(x + 3, y + 3, w - 6, 26, "#ade0f648");
      for (let i = 6; i < w - 10; i += 23) {
        for (let j = 0; j < 8; j++)
          r(x + i + 7 - j, y + j + 5, 2, 1, "#ffffff9a");
        if (i + 16 < w - 4) r(x + i + 16, y + 2, 3, 28, ink);
      }
      box(x - 2, y + 29, w + 4, 6, cream);
      return;
    }
    box(x, y, w, 33, "#7fa6e0");
    r(x + 3, y + 12, w - 6, 14, "#efb3ac");
    r(x + 3, y + 19, w - 6, 8, "#ffd395");
    for (let i = 3; i < w - 9; i += 7) {
      const h = ((i * 3) % 14) + 4;
      r(x + i, y + 29 - h, 7, h, "#766caa");
      r(x + i + 2, y + 30 - h, 2, 2, cream);
    }
    for (let i = 22; i < w - 5; i += 23) r(x + i, y + 2, 3, 28, ink);
    box(x - 2, y + 29, w + 4, 6, cream);
  }
  function floor(x: number, y: number, w: number, h: number, color: string) {
    r(x, y, w, h, color);
    for (let j = 0; j < h; j += 16) {
      r(x, y + j, w, 1, "#35254423");
      r(x, y + j + 1, w, 1, "#fffae536");
      for (let i = j % 32 ? 16 : 0; i < w; i += 32) {
        r(x + i, y + j, 1, 16, "#35254422");
        r(x + i + 4, y + j + 6, 8, 1, "#fff4cb38");
      }
    }
  }
  floor(0, 0, 640, 416, "#d6c6bb");
  for (const a of rooms) {
    const x = a.x * 16,
      y = a.y * 16,
      w = a.w * 16;
    floor(x, y, w, a.h * 16, a.floor);
    box(x, y, w, 48, "#e6d9c9");
    r(x + 2, y + 37, w - 4, 8, a.accent);
    r(x + 2, y + 4, w - 4, 4, "#826b9344");
    r(x, y + 48, w, 5, "#36295130");
    for (const edge of [x, x + w - 6]) {
      box(edge, y, 6, a.h * 16, dark);
      r(edge + 2, y + 4, 2, a.h * 16 - 8, "#bcb4ce");
    }
    for (const edge of [x + 8, x + w - 22]) box(edge, y + 12, 14, 8, "#ffcc79");
  }
  for (let x = 8; x < 640; x += 16) {
    r(x, 182, 8, 2, "#ac927f");
    r(x, 186, 8, 1, cream);
  }
  // Meeting room
  rug(34, 61, 145, 86, "#8c79bf");
  box(51, 7, 106, 34, white);
  for (let i = 0; i < 5; i++) {
    r(59 + i * 9, 33 - i * 4, 6, 4 + i * 4, "#6babb7");
    r(
      114 + (i % 3) * 12,
      14 + Math.floor(i / 3) * 11,
      9,
      8,
      [wood, "#76cac0", "#ffd56f"][i % 3],
    );
  }
  for (const x of [72, 104, 136]) chair(x, 83, "#6659a1");
  desk(49, 112, 110);
  cup(64, 98);
  cup(137, 96);
  r(98, 88, 14, 10, white);
  r(101, 91, 7, 1, dark);
  plant(23, 67);
  plant(186, 67);
  // Studio
  windowPane(250, 7, 138);
  plant(228, 79);
  plant(411, 79);
  station(280, -1);
  station(360, 1);
  box(302, 77, 36, 29, wood);
  box(305, 81, 30, 11, cream);
  box(305, 93, 30, 10, cream);
  plant(320, 80);
  // Research
  shelves(460, 7, 51);
  windowPane(519, 7, 49);
  shelves(576, 7, 40);
  station(504, -1, true);
  station(600, -1, true);
  box(521, 61, 24, 48, dark);
  for (let i = 0; i < 5; i++) {
    box(523, 64 + i * 8, 20, 9, ink);
    r(526, 67 + i * 8, 3, 2, i === 2 ? wood : mint);
    r(533, 67 + i * 8, 6, 1, cream);
  }
  // Kitchen
  windowPane(136, 231, 75);
  box(22, 252, 34, 62, "#c9d4e2");
  r(24, 274, 30, 2, ink);
  r(48, 281, 3, 12, dark);
  box(126, 270, 100, 37, cream);
  for (let x = 126; x < 216; x += 25) {
    box(x, 285, 25, 22, "#6ca799");
    r(x + 8, 289, 9, 2, ink);
  }
  box(125, 265, 102, 20, "#ffdda5");
  box(135, 268, 32, 13, "#839eb0");
  box(147, 260, 6, 13, white);
  box(175, 248, 25, 31, dark);
  r(180, 256, 15, 18, ink);
  r(182, 251, 11, 2, mint);
  cup(183, 274);
  cup(205, 276);
  plant(70, 283);
  rug(63, 352, 112, 52, "#528c84");
  desk(76, 388, 86);
  cup(94, 374);
  cup(139, 370);
  for (const x of [91, 144]) chair(x, 405, "#ed9765");
  // Collaboration
  windowPane(270, 231, 46);
  windowPane(396, 231, 95);
  shelves(515, 231, 94);
  rug(298, 290, 173, 108, "#be6966");
  function sofa(x: number, y: number, w: number) {
    box(x, y, w, 30, "#dd7559");
    for (let i = 5; i < w - 10; i += 24) box(x + i, y + 7, 25, 20, "#f7a369");
    box(x + 2, y - 3, w - 4, 16, "#ee895d");
    for (const dx of [0, w - 10]) box(x + dx, y + 6, 11, 23, wood);
  }
  sofa(362, 277, 106);
  plant(275, 311);
  plant(487, 311);
  desk(344, 378, 85);
  cup(361, 364);
  r(389, 353, 17, 12, cream);
  r(390, 354, 13, 2, dark);
  chair(329, 391, "#df885d");
  chair(448, 391, "#df885d");
  box(515, 286, 93, 89, "#695f92");
  box(522, 293, 79, 75, "#394668");
  for (let i = 0; i < 3; i++) {
    box(526 + i * 24, 298, 22, 65, dark);
    for (let j = 0; j < 6; j++) {
      r(530 + i * 24, 305 + j * 9, 14, 6, ink);
      r(532 + i * 24, 307 + j * 9, 3, 2, (i + j) % 3 ? mint : wood);
    }
  }
  plant(518, 386);
  plant(609, 386);
  for (const x of [104, 344]) {
    floor(x - 17, 224, 34, 48, x === 104 ? "#abd1bd" : "#e6b68a");
    box(x - 21, 224, 6, 49, dark);
    box(x + 15, 224, 6, 49, dark);
    r(x - 14, 226, 28, 2, cream);
    r(x - 14, 230, 28, 2, cream);
  }
  box(0, 408, 640, 8, dark);
}
