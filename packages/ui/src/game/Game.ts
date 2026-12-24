import Phaser from "phaser";
import * as Colyseus from "colyseus.js";
import type { OfficeState, AgentState } from "./schema";
import { eventBus } from "../events";
import { interior, rooms } from "./interior";

let activeRoom: Colyseus.Room<OfficeState> | undefined;
export function getColyseusRoom() {
  return activeRoom;
}
type Avatar = {
  sprite: Phaser.GameObjects.Sprite;
  agent: AgentState;
  tag: HTMLButtonElement;
  speech: HTMLElement;
};
const point = (tile: number) => tile * 16 + 8;
export class OfficeScene extends Phaser.Scene {
  private avatars = new Map<string, Avatar>();
  private follow = "";
  private base = 1;
  private labels: HTMLElement[] = [];
  preload() {
    for (let i = 0; i < 6; i++)
      this.load.spritesheet(
        "person" + i,
        "/assets/characters/char_" + i + ".png",
        { frameWidth: 16, frameHeight: 32 },
      );
  }
  create() {
    const map = this.textures.createCanvas("interior", 640, 416)!;
    interior(map.context);
    map.refresh();
    this.add.image(0, 0, "interior").setOrigin(0);
    const cam = this.cameras.main;
    cam.roundPixels = true;
    const overlay = document.getElementById("phaser-container")!;
    for (const room of rooms) {
      const label = document.createElement("span");
      label.className = "room-label";
      label.textContent = room.name;
      overlay.append(label);
      this.labels.push(label);
    }
    const center = () => {
      this.follow = "";
      const { width: w, height: h } = this.scale;
      this.base = Math.min((w - 24) / 640, (h - 150) / 416);
      this.base = Math.max(0.32, this.base);
      const portrait = w < 650 && h > w;
      cam
        .setZoom(portrait ? Math.min(1.6, (h - 165) / 416) : this.base)
        .centerOn(320, 211);
    };
    center();
    this.scale.on("resize", center);
    const zoom = (factor: number) => {
      const x = cam.scrollX + cam.width / 2,
        y = cam.scrollY + cam.height / 2;
      cam
        .setZoom(
          Phaser.Math.Clamp(
            cam.zoom * factor,
            this.base,
            Math.max(5, this.base * 2),
          ),
        )
        .centerOn(x, y);
    };
    eventBus.addEventListener("zoom", (e) => {
      const n = (e as CustomEvent).detail;
      if (n) zoom(n);
      else center();
    });
    eventBus.addEventListener("gather", () => {
      center();
      if (cam.width < 650) this.follow = "alice";
    });
    eventBus.addEventListener("locate", (e) => {
      this.follow = (e as CustomEvent).detail;
      cam.setZoom(Math.max(this.base, 2.5));
    });
    this.input.on("wheel", (_: unknown, __: unknown, ___: number, dy: number) =>
      zoom(Math.exp(-dy / 600)),
    );
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (!p.isDown) return;
      this.follow = "";
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom;
      cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom;
    });
    const client = new Colyseus.Client(
      (location.protocol === "https:" ? "wss://" : "ws://") + location.host,
    );
    client
      .joinOrCreate<OfficeState>("office")
      .then((room) => {
        room.onLeave(() => {
          activeRoom = undefined;
          eventBus.dispatchEvent(new Event("offline"));
        });
        room.onMessage("chat", (detail) =>
          eventBus.dispatchEvent(new CustomEvent("chat-message", { detail })),
        );
        room.onStateChange.once((state) => {
          activeRoom = room;
          state.agents.onAdd((agent, id) => {
            const key = "person" + (this.avatars.size % 6);
            const sprite = this.add
              .sprite(point(agent.x), point(agent.y) + 7, key, 1)
              .setOrigin(0.5, 1);
            const tag = document.createElement("button"),
              speech = document.createElement("div");
            tag.className = "person-label";
            tag.textContent = agent.name;
            tag.onclick = () =>
              eventBus.dispatchEvent(
                new CustomEvent("agent-focus", { detail: { id } }),
              );
            speech.className = "speech";
            overlay.append(tag, speech);
            this.avatars.set(id, { sprite, agent, tag, speech });
          });
          state.agents.onRemove((_, id) => {
            const item = this.avatars.get(id);
            if (item) {
              item.sprite.destroy();
              item.tag.remove();
              item.speech.remove();
              this.avatars.delete(id);
            }
          });
          eventBus.dispatchEvent(new Event("ready"));
        });
      })
      .catch(() => eventBus.dispatchEvent(new Event("offline")));
  }
  update(time: number, delta: number) {
    const cam = this.cameras.main,
      { width: w, height: h, zoom: z } = cam;
    const walking = Array.from(this.avatars.values()).find(
      (a) => a.agent.action === "walk",
    );
    if (walking && w < 650 && !this.follow && z > this.base)
      this.follow = walking.agent.id;
    const target = this.avatars.get(this.follow)?.sprite;
    if (target) cam.centerOn(target.x, target.y);
    const dx = Math.max(0, 320 - (w - 24) / 2 / z),
      dy = Math.max(0, 208 - (h - 150) / 2 / z);
    cam.scrollX =
      Phaser.Math.Clamp(cam.scrollX + w / 2, 320 - dx, 320 + dx) - w / 2;
    cam.scrollY =
      Phaser.Math.Clamp(cam.scrollY + h / 2, 211 - dy, 211 + dy) - h / 2;
    const screenX = (x: number) =>
      Math.round((x - cam.scrollX - w / 2) * z + w / 2);
    const screenY = (y: number) =>
      Math.round((y - cam.scrollY - h / 2) * z + h / 2);
    const place = (el: HTMLElement, x: number, y: number) => {
      const pos = "translate(" + x + "px," + y + "px) translate(-50%, -100%)";
      if (el.style.transform !== pos) el.style.transform = pos;
    };
    rooms.forEach(({ x, y, w: rw }, i) => {
      const label = this.labels[i];
      label.hidden = z < 0.8;
      place(label, screenX((x + rw / 2) * 16), screenY(y * 16 + 2));
    });
    let lastX = -1000,
      lastY = -1000;
    for (const { agent: a, sprite: s, tag, speech } of this.avatars.values()) {
      const tx = point(a.x),
        ty = point(a.y) + 7;
      const vx = tx - s.x,
        vy = ty - s.y,
        d = Math.hypot(vx, vy);
      const f = d ? Math.min(1, (delta * 0.17) / d) : 1;
      s.setPosition(s.x + vx * f, s.y + vy * f).setDepth(s.y);
      const walk = a.action === "walk";
      const row = walk
        ? a.direction === "left" || a.direction === "right"
          ? 14
          : a.direction === "up"
            ? 7
            : 0
        : 0;
      s.setFlipX(row === 14 && a.direction === "left").setFrame(
        row + (walk ? [0, 1, 2, 1][Math.floor(time / 125) % 4] : 1),
      );
      const x = screenX(s.x),
        y = screenY(s.y);
      const caption = a.name + (a.action === "thinking" ? " …" : "");
      if (tag.textContent !== caption) tag.textContent = caption;
      place(tag, x, y + (z < 1 ? 19 : 23));
      speech.hidden = !a.thought || x < 0 || x > w || y < 0 || y > h;
      if (!speech.hidden) {
        if (speech.textContent !== a.thought) speech.textContent = a.thought;
        const bx = Phaser.Math.Clamp(
          x,
          Math.min(112, w / 2),
          Math.max(w - 112, w / 2),
        );
        let by = Math.max(140, screenY(s.y - 32));
        if (Math.abs(bx - lastX) < 215 && Math.abs(by - lastY) < 95)
          by = lastY - 88;
        if (by < 100) speech.hidden = true;
        else place(speech, bx, by);
        lastX = bx;
        lastY = by;
      }
    }
  }
}
export function setupPhaser(parent: string) {
  return new Phaser.Game({
    type: Phaser.CANVAS,
    parent,
    backgroundColor: "#201e32",
    scene: [OfficeScene],
    pixelArt: true,
    scale: { mode: Phaser.Scale.RESIZE },
    input: { keyboard: false },
    fps: { target: 30, forceSetTimeOut: true },
    audio: { noAudio: true },
  });
}
