import { houseCat } from "./cat";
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
  private props!: Phaser.GameObjects.Graphics;
  private cat!: ReturnType<typeof houseCat>;
  private meow!: HTMLElement;
  private started = 0;
  private bubble(name: string, src: string) {
    const el = document.createElement("div");
    el.className = "speech";
    el.hidden = true;
    const pic = document.createElement("img");
    pic.alt = "";
    pic.src = src;
    const body = document.createElement("div"),
      label = document.createElement("b");
    label.textContent = name + ": ";
    body.append(label, document.createElement("span"));
    el.append(pic, body);
    return el;
  }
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
    this.started = this.time.now;
    this.cat = houseCat(this);
    this.props = this.add.graphics().setDepth(500);
    this.meow = this.bubble("Pip", this.cat.portrait);
    this.meow.classList.add("aside-action", "pet");
    overlay.append(this.meow);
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
      this.base = Math.min((w - 24) / 640, (h - 188) / 416);
      this.base = Math.max(0.32, this.base);
      const portrait = w < 650 && h > w;
      cam
        .setZoom(
          portrait
            ? Math.min(1.6, Math.max(this.base, (h - 188) / 416))
            : this.base,
        )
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
      .joinOrCreate<OfficeState>("office", {
        company:
          new URLSearchParams(location.search).get("company") || "meadow",
      })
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
            const key =
              "person" +
              (id === "alice" ? 1 : id === "bob" ? 0 : this.avatars.size % 6);
            const sprite = this.add
              .sprite(point(agent.x), point(agent.y) + 7, key, 1)
              .setOrigin(0.5, 1);
            const tag = document.createElement("button"),
              speech = this.bubble(agent.name, this.textures.getBase64(key, 1));
            tag.className = "person-label";
            tag.textContent = agent.name;
            tag.onclick = () =>
              eventBus.dispatchEvent(
                new CustomEvent("agent-focus", { detail: { id } }),
              );
            speech.classList.toggle("cool", this.avatars.size % 2 === 0);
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
      dy = Math.max(0, 208 - (h - 188) / 2 / z);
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
      label.hidden =
        z < 0.8 ||
        (screenY(y * 16 + 2) < 87 && screenX((x + rw / 2) * 16) < 395);
      place(label, screenX((x + rw / 2) * 16), screenY(y * 16 + 2));
    });
    const sound = this.cat.animate(time - this.started);
    const petX = screenX(this.cat.pet.x);
    this.meow.hidden = !sound || petX < 0 || petX > w;
    if (!this.meow.hidden) {
      const msg = this.meow.querySelector("span")!;
      if (msg.textContent !== sound) msg.textContent = sound;
      place(
        this.meow,
        Phaser.Math.Clamp(petX, 94, w - 94),
        screenY(this.cat.pet.y - 13),
      );
    }
    this.props.clear();
    const occupied: { x: number; y: number; height: number }[] = [];
    const labels: { x: number; y: number }[] = [];
    for (const { agent: a, sprite: s, tag, speech } of this.avatars.values()) {
      const seated =
        a.action !== "walk" && a.y === 8 && [17, 22, 31, 37].includes(a.x);
      const couch =
        a.action !== "walk" && a.y === 20 && [24, 26, 28].includes(a.x);
      const tx = point(a.x),
        ty = seated ? 103 : couch ? 302 : point(a.y) + 7;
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
      s.setFlipX(
        seated ? a.x !== 22 : row === 14 && a.direction === "left",
      ).setFrame(
        seated
          ? 15
          : row + (walk ? [0, 1, 2, 1][Math.floor(time / 125) % 4] : 1),
      );
      const x = screenX(s.x),
        y = screenY(s.y);
      if (d < 1 && (seated || couch)) {
        const left = Math.round(s.x),
          bottom = Math.round(s.y);
        const g = this.props;
        if (seated) {
          const dir = a.x === 22 ? 1 : -1;
          const dy = Math.floor(time / 180) % 2;
          g.fillStyle(0x342e4a).fillRect(left - 5, bottom - 5, 10, 6);
          g.fillStyle(0xf4bb8b).fillRect(
            left + (dir === 1 ? 4 : -10),
            bottom - 14 + dy,
            6,
            3,
          );
          g.fillStyle(0x373052).fillRect(
            left + (dir === 1 ? 3 : -6),
            bottom - 4,
            4,
            8,
          );
        } else {
          g.fillStyle(0xec975d).fillRect(left - 7, bottom - 5, 14, 6);
          for (const offset of [-5, 1])
            g.fillStyle(0x413252)
              .fillRect(left + offset, bottom - 6, 4, 8)
              .fillStyle(0x27243a)
              .fillRect(left + offset, bottom, 5, 3);
        }
      }
      const caption = a.name;
      if (tag.textContent !== caption) tag.textContent = caption;
      let tyLabel = y + (z < 1 ? 19 : 23);
      for (const l of labels)
        if (Math.abs(l.x - x) < 54 && Math.abs(l.y - tyLabel) < 25)
          tyLabel = l.y + 26;
      labels.push({ x, y: tyLabel });
      place(tag, x, tyLabel);
      if (a.action === "reading" || a.action === "coffee") {
        const book = a.action === "reading";
        const left = Math.round(s.x) - (book ? 6 : 3);
        const top =
          Math.round(s.y) -
          (book ? 12 : 11 + Math.max(0, Math.round(Math.sin(time / 600) * 5)));
        const g = this.props;
        if (book) {
          g.fillStyle(0x522e4e)
            .fillRect(left, top, 13, 8)
            .fillStyle(0xffd589)
            .fillRect(left + 1, top + 1, 11, 5)
            .fillStyle(0xaf6c55)
            .fillRect(left + 6, top + 1, 1, 6);
        } else {
          g.fillStyle(0x302944)
            .fillRect(left, top, 7, 6)
            .fillRect(left + 6, top + 1, 3, 3)
            .fillStyle(0xfff5d3)
            .fillRect(left + 1, top + 1, 5, 4)
            .fillStyle(0x905236)
            .fillRect(left + 1, top + 1, 5, 1)
            .fillStyle(0xfff5d3, 0.8)
            .fillRect(left + 3, top - 2 - (Math.floor(time / 500) % 3), 1, 2);
        }
      }
      const action = (
        {
          coffee: "*sips coffee*",
          reading: "*reads a book*",
          reviewing: "*reviewing Meadow*",
        } as Record<string, string>
      )[a.action];
      const typing = a.action === "thinking";
      speech.classList.toggle("typing", typing);
      const words = typing ? "Typing…" : a.thought || action;
      speech.hidden = !words || x < 0 || x > w || y < 0 || y > h;
      if (!speech.hidden) {
        speech.classList.toggle("aside-action", !typing && !a.thought);
        const msg = speech.querySelector("span")!;
        if (typing) {
          if (!msg.querySelector("i")) {
            msg.replaceChildren(
              ...[1, 2, 3].map(() => document.createElement("i")),
            );
            msg.setAttribute("aria-label", "Typing");
          }
        } else if (msg.textContent !== words) {
          msg.removeAttribute("aria-label");
          msg.textContent = words;
        }
        const bx = Phaser.Math.Clamp(
          x,
          Math.min(typing ? 32 : 145, w / 2),
          Math.max(w - (typing ? 32 : 145), w / 2),
        );
        let by = Math.max(140, screenY(s.y - 32));
        const height = speech.offsetHeight;
        for (const l of occupied) {
          if (
            Math.abs(bx - l.x) < 286 &&
            by > l.y - l.height - 6 &&
            by - height < l.y + 6
          )
            by = l.y - l.height - 8;
        }
        if (by < height + 8) speech.hidden = true;
        else {
          place(speech, bx, by);
          occupied.push({ x: bx, y: by, height });
        }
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
