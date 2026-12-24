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

export const sheets = [
  "wind",
  "house",
  "lab",
  "center",
  "people",
  "boxes",
  "dolls",
];
type Sheet = (name: string) => HTMLImageElement;

// The matte varies between NPC groups and doll rows.
export function cut(
  c: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext("2d")!;
  ctx.drawImage(image, x, y, w, h, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h),
    data = pixels.data;
  for (let i = 0; i < data.length; i += 4)
    if (
      data[i] === data[0] &&
      data[i + 1] === data[1] &&
      data[i + 2] === data[2]
    )
      data[i + 3] = 0;
  ctx.putImageData(pixels, 0, 0);
  c.drawImage(tmp, 0, 0);
}

export function interior(c: CanvasRenderingContext2D, get: Sheet) {
  c.imageSmoothingEnabled = false;
  function stamp(
    key: string,
    sx: number,
    sy: number,
    w: number,
    h: number,
    x: number,
    y: number,
    width = w,
    height = h,
  ) {
    for (let i = 0; i < width; i += w)
      for (let j = 0; j < height; j += h) {
        const a = Math.min(w, width - i),
          b = Math.min(h, height - j);
        c.drawImage(get(key), sx, sy, a, b, x + i, y + j, a, b);
      }
  }
  const wood = (x: number, y: number, w: number, h: number) =>
    stamp("house", 96, 82, 12, 16, x, y, w, h);
  const tile = (x: number, y: number, w: number, h: number) =>
    stamp("wind", 120, 66, 16, 16, x, y, w, h);
  const line = (
    x: number,
    y: number,
    w: number,
    h: number,
    color = "#353448",
  ) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };

  // Each opaque scanline excludes the source room's wall, shadow and floor.
  function plant(x: number, y: number) {
    const inset = [
      7, 5, 4, 3, 3, 2, 2, 1, 1, 1, 1, 1, 1, 3, 3, 4, 5, 5, 4, 3, 2, 1, 1, 1, 1,
      1, 1, 1, 1, 2, 2, 3,
    ];
    inset.forEach((a, i) =>
      stamp("wind", 23 + a, 31 + i, 16 - 2 * a, 1, x + a, y + i),
    );
  }
  const ink = "#37364b",
    steel = "#7c849e",
    paper = "#fffbed",
    blue = "#65c7e8",
    coral = "#e37460";
  function panel(x: number, y: number, w: number, h: number, fill: string) {
    line(x, y, w, h, ink);
    line(x + 1, y + 1, w - 2, h - 2, fill);
    line(x + 2, y + 1, w - 4, 1, "#ffffff88");
  }
  function board(x: number, y: number, w: number) {
    panel(x, y, w, 23, paper);
    for (let i = 0; i < 3; i++) {
      let left = x + 4 + i * Math.floor((w - 6) / 3);
      line(left, y + 4, 9, 2, steel);
      for (let j = 0; j < 3 - i; j++)
        line(
          left + (j % 2) * 6,
          y + 8 + Math.floor(j / 2) * 6,
          5,
          5,
          [coral, blue, "#edbe54"][i],
        );
    }
    line(x - 1, y + 22, w + 2, 2, steel);
  }
  function display(
    x: number,
    y: number,
    w: number,
    h: number,
    projection = false,
  ) {
    panel(x, y, w, h, ink);
    line(x + 2, y + 2, w - 4, h - 5, projection ? paper : "#243659");
    line(x + 5, y + 5, w / 2 - 6, 3, projection ? steel : blue);
    for (let i = 0; i < 3; i++)
      line(
        x + 5,
        y + 11 + i * 4,
        w / 3 - i * 2,
        2,
        projection ? "#afbad2" : "#587da9",
      );
    for (let i = 0; i < 4; i++)
      line(
        x + w - 23 + i * 5,
        y + h - 10 - i * 4,
        4,
        4 + i * 4,
        i === 3 ? coral : blue,
      );
    line(x + w - 5, y + h - 2, 2, 1, "#9ef6b0");
    if (projection) line(x - 3, y - 2, w + 6, 3, steel);
  }
  function chair(x: number, y: number) {
    panel(x, y + 4, 14, 10, steel);
    panel(x + 1, y, 12, 9, "#8bbce4");
    line(x + 2, y + 8, 10, 2, "#5582ae");
  }
  function table(x: number, y: number, seats: number) {
    const w = seats * 26 + 8;
    for (let i = 0; i < seats; i++) chair(x + 10 + i * 26, y - 10);
    panel(x, y + 5, w, 32, "#945b46");
    panel(x, y, w, 31, "#e6aa65");
    line(x + 3, y + 3, w - 6, 25, "#ffda92");
    line(x + 4, y + 15, w - 8, 1, "#ecbb7d");
    for (let i = 0; i < seats; i++) {
      const a = x + 10 + i * 26;
      chair(a, y + 33);
      if (i % 2 === 0) {
        panel(a, y + 5, 10, 7, paper);
        line(a + 2, y + 7, 6, 1, steel);
        line(a + 2, y + 9, 4, 1, blue);
      } else {
        panel(a, y + 19, 14, 8, "#50749d");
        line(a + 1, y + 25, 12, 2, "#b8c8d4");
      }
    }
  }
  function desk(x: number, y: number, right = false) {
    c.save();
    c.translate(x, y);
    if (!right) c.scale(-1, 1);
    stamp("wind", 295, 125, 14, 15, -7, 11);
    stamp("wind", 311, 117, 14, 28, 8, 3);
    c.restore();
  }

  function rug(
    x: number,
    y: number,
    w: number,
    h: number,
    base: string,
    trim: string,
  ) {
    line(x, y + 2, w, h, "#453546");
    line(x, y, w, h, base);
    for (const edge of [2, 5]) {
      line(x + edge, y + edge, w - edge * 2, 1, trim);
      line(x + edge, y + h - edge - 1, w - edge * 2, 1, trim);
      for (const a of [x + edge, x + w - edge - 1])
        line(a, y + edge, 1, h - edge * 2, trim);
    }
    for (let i = 9; i < w - 8; i += 8)
      for (const j of [9, h - 11]) {
        line(x + i, y + j, 3, 1, trim);
        line(x + i + 1, y + j - 1, 1, 3, trim);
      }
  }
  function art(cx: number, kind: number) {
    const x = Math.round(cx) - 17,
      y = 155;
    panel(x, y, 34, 22, "#a87344");
    const sky = [
      "#68bada",
      "#403658",
      "#f8a960",
      "#346d98",
      "#252c50",
      "#aa789e",
    ][kind];
    line(x + 2, y + 2, 30, 18, sky);
    for (let i = 0; i < 15; i++) {
      const h = Math.round(4 + 2 * Math.cos(i * 0.65 + kind));
      line(x + 2 + i * 2, y + 20 - h, 2, h, kind % 2 ? "#22364a" : "#4f855e");
    }
    line(x + 5, y + 5, 4, 4, paper);
    const images = [
      ["p....p", "pppppp", "pkppkp", "ppsspp", "pskksp", "pppppp"],
      ["wwwwww", "wwwwww", "wkkwkk", "wkkwkk", "wwwwww", ".wkwk."],
      ["...r...", "..rrr..", ".rrwrr.", "rrrwrrr", "..www..", "..www.."],
      [
        "....w..",
        "...ww..",
        "..www..",
        ".wwww..",
        "...k...",
        "rkkkkkr",
        ".rrrrr.",
      ],
      [
        "..w...w",
        "..ww.ww",
        "..wwwww",
        "..wkwkw",
        "...www.",
        "wwwww..",
        ".w..w..",
      ],
      [
        "...w...",
        "..www..",
        ".wwwww.",
        ".rwwwr.",
        "rrwwwrr",
        "..rsr..",
        "...s...",
      ],
    ];
    const palette: Record<string, string> = {
      p: "#ff9da0",
      s: "#d9626b",
      w: paper,
      k: "#23243a",
      r: "#ec5c48",
    };
    images[kind].forEach((row, j) =>
      [...row].forEach((v, i) => {
        if (palette[v]) line(x + 11 + 2 * i, y + 4 + j * 2, 2, 2, palette[v]);
      }),
    );
  }
  tile(0, 0, 640, 416);
  wood(0, 0, 208, 160);
  stamp("lab", 285, 49, 25, 33, 0, 0, 208, 33);
  for (const x of [14, 42]) {
    panel(x, 8, 23, 20, blue);
    line(x + 2, 10, 19, 3, "#a8dcf1");
    line(x + 11, 9, 2, 18, paper);
    line(x + 1, 18, 21, 2, paper);
    line(x - 1, 27, 25, 2, steel);
  }
  display(73, 8, 64, 32, true);
  board(143, 7, 40);
  rug(32, 44, 144, 86, "#825370", "#db9c82");
  table(48, 68, 4);
  panel(96, 78, 16, 13, "#cccfe0");
  panel(101, 76, 6, 4, blue);
  line(99, 86, 7, 2, steel);
  for (const x of [10, 185]) plant(x, 27);
  stamp("wind", 140, 18, 64, 46, 208, 0, 224, 46);
  for (const x of [216, 246]) stamp("wind", 296, 32, 30, 32, x, 14);
  stamp("wind", 88, 34, 46, 30, 377, 16);
  board(290, 10, 72);
  stamp("lab", 130, 120, 48, 48, 432, 0, 208, 160);
  stamp("lab", 76, 49, 128, 45, 432, 0);
  stamp("lab", 221, 49, 48, 57, 560, 0);
  stamp("lab", 173, 49, 31, 45, 608, 0);
  for (const x of [280, 360, 504, 600]) {
    desk(x, 74, x === 360);
    desk(x < 432 ? x + (x === 280 ? -52 : 52) : x - 40, 50, x === 280);
  }
  for (const x of [215, 410, 440, 614]) plant(x, 112);
  for (const x of [0, 208, 432]) {
    const w = x === 208 ? 224 : 208;
    line(x, 0, w, 4);
    line(x, 0, 5, 160);
    for (const start of [x, x + w / 2 + 28]) {
      const width = w / 2 - 28;
      stamp("wind", 140, 18, 64, 33, start, 150, width, 33);
      line(start, 150, width, 3);
      line(start, 181, width, 2, steel);
      art(
        start + width / 2,
        (x === 0 ? 0 : x === 208 ? 2 : 4) + (start === x ? 0 : 1),
      );
    }
  }
  line(635, 0, 5, 160);
  for (const x of [6, 191, 434, 618]) plant(x, 171);
  wood(0, 224, 640, 192);
  rug(485, 282, 148, 77, "#405f82", "#8cbfc4");
  rug(67, 344, 92, 44, "#8b4c40", "#e6b669");
  for (const [x, w] of [
    [0, 80],
    [128, 192],
    [368, 272],
  ]) {
    stamp("wind", 140, 18, 64, 33, x, 224, w, 33);
    for (const i of [24, 134, 384, 437, 477])
      if (i >= x && i + 28 < x + w) stamp("wind", 89, 157, 28, 7, i, 229);
    line(x, 224, w, 3);
  }
  panel(6, 252, 68, 18, "#995e4a");
  panel(6, 250, 68, 9, "#c2cad8");
  stamp("house", 41, 42, 29, 19, 7, 250);
  stamp("house", 104, 32, 16, 30, 61, 240);
  panel(39, 252, 16, 5, steel);
  line(45, 246, 2, 9, ink);
  line(45, 246, 5, 2, ink);

  display(171, 231, 52, 26);
  // Espresso bar with a grinder, stacked cups and a coffee machine.
  panel(133, 266, 87, 16, "#995e4a");
  panel(131, 260, 91, 12, "#f9d990");
  // Brushed steel espresso machine, hopper, gauge, group head and steam wand.
  panel(139, 235, 13, 9, "#624434");
  line(138, 234, 15, 2, ink);
  panel(135, 242, 32, 26, "#b6c1cb");
  line(137, 244, 28, 2, paper);
  panel(137, 252, 28, 14, ink);
  panel(148, 244, 7, 7, paper);
  line(151, 246, 1, 3, coral);
  for (const x of [139, 143, 157, 161]) panel(x, 247, 3, 3, blue);
  line(148, 252, 8, 4, steel);
  line(154, 255, 7, 2, "#96654a");
  line(162, 253, 2, 9, paper);
  line(160, 261, 3, 2, paper);
  line(148, 260, 8, 5, paper);
  line(138, 265, 26, 2, steel);
  panel(177, 258, 39, 11, "#a46644");
  for (const [i, color] of [blue, coral, "#9cba5a", "#efb543"].entries()) {
    panel(179 + i * 9, 253 + (i % 2) * 2, 8, 11, color);
    line(181 + i * 9, 258, 4, 2, paper);
  }
  for (const x of [136, 168, 200]) chair(x - 7, 279);
  for (const x of [248, 312, 392, 472, 520, 584]) chair(x - 7, 126);
  // Table tennis court between the bookcase and conference table.
  panel(400, 355, 64, 32, "#236884");
  line(402, 358, 60, 24, "#288e9a");
  for (const y of [357, 370, 382]) line(401, y, 62, 1, paper);
  line(431, 353, 3, 34, ink);
  line(432, 353, 1, 33, paper);
  for (const x of [404, 456]) line(x, 387, 4, 5, ink);
  for (const x of [20, 176]) {
    stamp("house", 72, 106, 32, 33, x, 350);
    for (const dx of [-14, 32]) chair(x + dx, 360);
  }
  board(257, 231, 51);
  stamp("house", 120, 102, 16, 36, 368, 273);
  stamp("house", 134, 102, 2, 36, 384, 273, 80, 36);
  stamp("house", 168, 102, 16, 36, 464, 273);
  for (const x of [392, 424, 456]) stamp("house", 136, 113, 16, 15, x - 8, 286);
  display(514, 229, 94, 46);
  table(492, 300, 5);
  stamp("lab", 76, 49, 96, 45, 244, 351);
  for (const [i, x] of [258, 289, 319].entries()) {
    c.save();
    c.translate(x - 16, 331);
    cut(c, get("dolls"), i * 32, 128, 32, 32);
    c.restore();
  }
  for (const x of [5, 215, 613, 347, 482]) plant(x, 374);
  line(238, 224, 6, 192);
  line(0, 224, 4, 192);
  line(636, 224, 4, 192);
  line(0, 411, 640, 5);
}
