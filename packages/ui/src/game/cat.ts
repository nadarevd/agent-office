import Phaser from "phaser";
// Original two-step marmalade tabby. Movement stays on the open hallway tiles.
export function houseCat(scene: Phaser.Scene) {
  const colors: Record<string, string> = {
    x: "#392938",
    o: "#df7c41",
    g: "#ffbb60",
    w: "#fff1cf",
    p: "#e99088",
    b: "#3585ab",
  };
  for (let i = 0; i < 3; i++) {
    const t = scene.textures.createCanvas("cat" + i, 23, 18)!;
    const rows = [
      "           xx      xx",
      "           xgx    xgx",
      i === 1 ? " xx        xpgxxxxgpx" : "           xpgxxxxgpx",
      i === 1 ? "xogx       xggoggoggx" : "  xx       xggoggoggx",
      " xogx     xgggoooooggx",
      "  xgx xxxxxggggggggggx",
      i === 2 ? "  xgxxgogoxgxxggggxxgx" : "  xgxxgogoxggxggggxggx",
      "   xgggogoxgwwwwwwwwgx",
      "   xoggoggxwwwpwwwwwwx",
      "   xgggggggxwwwwwwwwx",
      "   xggggggggxbbbbbx",
      "   xogggooggwwggwx",
      "    xgggxxxxxgggwx",
      i === 1 ? "   xggxgx  xggxxwx" : "    xgxgx   xgxgwx",
      i === 1 ? "   xwwxwx  xwwxxwx" : "    xwxwx   xwxwwx",
      i === 1 ? "   xxxxxx  xxxxxxx" : "    xxxxx   xxxxxx",
    ];
    rows.forEach((row, y) =>
      [...row].forEach((code, x) => {
        if (colors[code]) {
          t.context.fillStyle = colors[code];
          t.context.fillRect(x, y, 1, 1);
        }
      }),
    );
    t.refresh();
  }
  const pet = scene.add.image(350, 198, "cat0").setDepth(199);
  const bowl = scene.add.graphics().setDepth(198);
  bowl
    .fillStyle(0x382b47)
    .fillRect(385, 200, 16, 6)
    .fillStyle(0x689ed5)
    .fillRect(386, 201, 14, 4)
    .fillStyle(0xb7f5ff)
    .fillRect(388, 201, 10, 2);
  return {
    pet,
    portrait: scene.textures.getBase64("cat0"),
    animate(time: number) {
      const t = time % 46000,
        reverse = t > 24000;
      const moving = t < 6000 || (reverse && t < 30000);
      const x = reverse
        ? 372 - Math.min(1, (t - 24000) / 6000) * 120
        : 252 + Math.min(1, t / 6000) * 120;
      pet
        .setX(Math.round(x))
        .setFlipX(reverse)
        .setTexture(
          "cat" + (moving ? Math.floor(t / 145) % 2 : t > 32000 ? 2 : 0),
        );
      pet.setY(
        t > 6100 && t < 10300 ? 198 + Math.round(Math.sin(t / 180) * 1.5) : 198,
      );
      return t > 6200 && t < 10200
        ? "*laps up water*"
        : t > 17000 && t < 19800
          ? "*mrrp?*"
          : t > 34000 && t < 37700
            ? "*purrs*"
            : "";
    },
  };
}
