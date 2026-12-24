import { houseCat } from "./cat";
import Phaser from "phaser";
import * as Colyseus from "colyseus.js";
import type { OfficeState, AgentState } from "./schema";
import { eventBus } from "../events";
import { interior, rooms, sheets, cut } from "./interior";

let activeRoom: Colyseus.Room<OfficeState> | undefined;
export function getColyseusRoom() {
  return activeRoom;
}
type Avatar = {
  sprite: Phaser.GameObjects.Sprite;
  agent: AgentState;
  tag: HTMLButtonElement;
  hint: HTMLSpanElement;
  speech: HTMLElement;
};
export const faces: string[] = [];
export const actorFaces = new Map<string, string>();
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
    pic.dataset.person = name;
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
    for (const key of sheets)
      this.load.image(key, "/assets/sinnoh/" + key + ".png");
  }
  create() {
    const get = (key: string) =>
      this.textures.get(key).getSourceImage() as HTMLImageElement;
    const map = this.textures.createCanvas("interior", 640, 416)!;
    interior(map.context, get);
    for (const [index, [gx, gy]] of [
      [2, 0],
      [5, 0],
      [4, 3],
      [0, 4],
      [5, 2],
      [1, 4],
      [7, 0],
      [1, 0],
      [3, 0],
      [4, 0],
      [6, 0],
      [8, 0],
      [9, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
      [5, 1],
      [6, 1],
      [7, 1],
      [8, 1],
      [9, 1],
      [0, 2],
      [2, 2],
    ].entries()) {
      const t = this.textures.createCanvas("person" + index, 17 * 32, 32)!;
      for (const [direction, poses] of [
        [8, 5, 11],
        [2, 0, 10],
        [4, 1, 7],
      ].entries()) {
        for (const [step, pose] of poses.entries()) {
          const frame = direction * 7 + step;
          t.context.save();
          t.context.translate(frame * 32, 1);
          // Leave a transparent gutter where adjoining character mattes meet.
          t.context.beginPath();
          t.context.rect(2, 0, 28, 31);
          t.context.clip();
          cut(
            t.context,
            get("people"),
            gx * 96 + (pose % 3) * 32,
            gy * 128 + Math.floor(pose / 3) * 32,
            32,
            32,
          );
          t.context.restore();
          t.add(frame, 0, frame * 32, 0, 32, 32);
        }
      }
      t.add("head", 0, 36, 6, 24, 24);
      t.refresh();
      faces[index] = this.textures.getBase64("person" + index, "head");
    }
    const border = document.createElement("canvas");
    border.width = 250;
    border.height = 44;
    for (const [name, y] of [
      ["neutral", 1],
      ["blue", 316],
    ] as const) {
      border
        .getContext("2d")!
        .drawImage(get("boxes"), 1, y, 250, 44, 0, 0, 250, 44);
      document.documentElement.style.setProperty(
        "--frame-" + name,
        "url(" + border.toDataURL() + ")",
      );
    }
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
    const resize = new ResizeObserver(() =>
      this.scale.setParentSize(overlay.clientWidth, overlay.clientHeight),
    );
    resize.observe(overlay);
    this.events.once("shutdown", () => resize.disconnect());
    const center = () => {
      const { width: w, height: h } = this.scale;
      this.base = Math.min((w - 48) / 640, (h - 116) / 416);
      this.base = Math.max(0.32, this.base);
      const portrait = w < 650 && h > w;
      cam
        .setZoom(
          portrait
            ? Math.min(1.6, Math.max(this.base, (h - 116) / 416))
            : this.base,
        )
        .centerOn(320, 211);
    };
    center();
    this.scale.on("resize", () => {
      center();
      if (this.follow) cam.setZoom(Math.max(this.base, 2.7));
    });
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
      else {
        this.follow = "";
        center();
      }
    });
    eventBus.addEventListener("gather", () => {
      this.follow = "";
      center();
      if (cam.width < 650) this.follow = "alice";
    });
    eventBus.addEventListener("locate", (e) => {
      this.follow = (e as CustomEvent).detail;
      cam.setZoom(Math.max(this.base * 1.65, 2.7));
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
            const key = "person" + agent.avatar;
            actorFaces.set(agent.name, faces[agent.avatar]);
            const sprite = this.add
              .sprite(point(agent.x), point(agent.y) + 7, key, 1)
              .setOrigin(0.5, 1);
            const tag = document.createElement("button"),
              speech = this.bubble(
                agent.name,
                this.textures.getBase64(key, "head"),
              );
            tag.className = "person-label";
            const hint = document.createElement("span");
            hint.className = "activity-hint";
            hint.hidden = true;
            document.body.append(hint);
            const updateHint = (e: PointerEvent) => {
              if (e.pointerType === "touch") return;
              hint.hidden = false;
              positionHint(hint, e.clientX, e.clientY);
            };
            tag.onpointermove = updateHint;
            tag.onpointerleave = () => {
              hint.hidden = true;
            };
            tag.onpointerdown = () => {
              hint.hidden = true;
            };
            tag.textContent = agent.name;
            tag.onclick = () =>
              eventBus.dispatchEvent(
                new CustomEvent("agent-focus", { detail: { id } }),
              );
            speech.classList.toggle("cool", this.avatars.size % 2 === 0);
            overlay.append(tag, speech);
            this.avatars.set(id, { sprite, agent, tag, speech, hint });
          });
          state.agents.onRemove((_, id) => {
            const item = this.avatars.get(id);
            if (item) {
              item.sprite.destroy();
              item.tag.remove();
              item.hint.remove();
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
    const dx = Math.max(0, 320 - (w - 48) / 2 / z),
      dy = Math.max(0, 208 - (h - 116) / 2 / z);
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
    const hot = document.getElementById("briefing");
    if (hot) {
      const bounds = this.game.canvas.getBoundingClientRect();
      const box = [
        screenX(73) + bounds.left,
        screenY(8) + bounds.top,
        Math.round(110 * z),
        Math.round(32 * z),
      ].map((n) => n + "px");
      const pos = box.join(",");
      if (hot.dataset.box !== pos) {
        hot.dataset.box = pos;
        [hot.style.left, hot.style.top, hot.style.width, hot.style.height] =
          box;
      }
    }
    rooms.forEach(({ x, y, w: rw }, i) => {
      const label = this.labels[i];
      label.hidden = z < 0.76;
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
    for (const {
      agent: a,
      sprite: s,
      tag,
      speech,
      hint,
    } of this.avatars.values()) {
      const key = "person" + a.avatar;
      if (s.texture.key !== key || tag.textContent !== a.name) {
        s.setTexture(key, 1);
        const pic = speech.querySelector("img")!;
        pic.src = faces[a.avatar];
        pic.dataset.person = a.name;
        speech.querySelector("b")!.textContent = a.name + ": ";
        actorFaces.set(a.name, pic.src);
      }
      const walk = a.action === "walk";
      const { x: col, y: r } = a;
      let tx = point(col),
        ty = point(r) + 7;
      let seated = false;
      if (!walk) {
        if (col < 13 && (r === 3 || r === 7)) {
          tx = 65 + [4, 5, 7, 8].indexOf(col) * 26;
          ty = r === 3 ? 65 : 108;
          seated = true;
        } else if (r === 4 || r === 6) {
          tx =
            ({ 14: 228, 25: 412, 28: 464, 35: 560 } as Record<number, number>)[
              col
            ] ?? tx;
          ty = r === 4 ? 72 : 95;
          seated = true;
        } else if (r === 8) {
          ty = 133;
          seated = true;
        } else if (r === 18 && col > 15) {
          ty = 295;
          seated = true;
        } else if (r === 17 && col < 15) {
          ty = 285;
          seated = true;
        } else if ((r === 22 || r === 17) && col >= 31) {
          tx = 509 + [31, 32, 33, 35].indexOf(col) * 26;
          ty = r === 17 ? 296 : 340;
          seated = true;
        } else if (r === 22 && col < 15) {
          tx = ({ 1: 13, 3: 59, 10: 169, 13: 215 } as Record<number, number>)[
            col
          ];
          ty = 367;
          seated = true;
        }
      }
      const vx = tx - s.x,
        vy = ty - s.y,
        d = Math.hypot(vx, vy);
      // The room sends a tile every 100 ms. Ease toward each sample without a stop between tiles.
      const f =
        d < 0.25 ? 1 : 1 - Math.exp(-Math.min(delta, 50) / (walk ? 68 : 38));
      if (d > 0) s.setPosition(s.x + vx * f, s.y + vy * f).setDepth(s.y);
      const row =
        a.direction === "left" || a.direction === "right"
          ? 14
          : a.direction === "up"
            ? 7
            : 0;
      s.setFlipX(a.direction === "left").setFrame(
        row + (walk ? [0, 1, 2, 1][Math.floor(time / 95) % 4] : 1),
      );
      if (a.action === "pong" && d < 2) {
        const g = this.props,
          left = col === 24;
        const t = (time % 1600) / 800,
          u = t < 1 ? t : 2 - t;
        const swing = left ? 1 - u : u;
        const px = left ? 400 : 464,
          py = 368 - Math.round(6 * Math.pow(swing, 7));
        g.fillStyle(0x5d3546)
          .fillRect(px - 1, py, 3, 7)
          .fillStyle(left ? 0xfa6652 : 0x407dc7)
          .fillCircle(px, py, 4);
        if (left) {
          const bx = Math.round(400 + 64 * u);
          const by = Math.round(
            365 - 12 * Math.abs(Math.sin(2 * Math.PI * u + Math.PI / 2)),
          );
          g.fillStyle(0x223752, 0.45)
            .fillEllipse(bx, 371, 6, 3)
            .fillStyle(0xffffff)
            .fillCircle(bx, by, 2);
        }
      }
      const x = screenX(s.x),
        y = screenY(s.y);
      s.setScale(1, d < 1 && seated ? 0.9 : 1);
      const caption = a.name;
      tag.style.setProperty("--reach", Math.round(z * 27 + 8) + "px");
      const activity =
        (
          {
            walk: "Walking",
            work: "Working",
            thinking: "Preparing a reply",
            reviewing: "Reviewing Meadow",
            pong: "Playing table tennis",
            coffee: "Having coffee",
            snack: "Eating a snack",
            water: "Drinking water",
            reading: "Reading",
            idle:
              r === 2
                ? "Checking the project board"
                : r === 20 && (col === 25 || col === 28)
                  ? "Discussing with a teammate"
                  : seated
                    ? "Seated · available"
                    : "Available",
          } as Record<string, string>
        )[a.action] || a.action;
      const detail =
        caption +
        " · " +
        activity +
        (a.currentTask ? " — " + a.currentTask : "");
      if (hint.textContent !== detail) hint.textContent = detail;
      if (tag.textContent !== caption) tag.textContent = caption;
      let tyLabel = y + (z < 1 ? 19 : 23);
      for (const l of labels)
        if (Math.abs(l.x - x) < 54 && Math.abs(l.y - tyLabel) < 25)
          tyLabel = l.y + 26;
      labels.push({ x, y: tyLabel });
      place(tag, x, tyLabel);
      if (["reading", "coffee", "water", "snack"].includes(a.action)) {
        const book = a.action === "reading";
        const left = Math.round(s.x) - (book ? 6 : 3);
        const top =
          Math.round(s.y) -
          (book ? 12 : 11 + Math.max(0, Math.round(Math.sin(time / 600) * 5)));
        const g = this.props;
        if (a.action === "water" || a.action === "snack") {
          g.fillStyle(a.action === "water" ? 0x60c6ec : 0xf09e50)
            .fillRect(left, top - 3, 6, 9)
            .fillStyle(0xffffff)
            .fillRect(left + 1, top - 3, 4, 2);
        } else if (book) {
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
          water: "*drinks water*",
          snack: "*grabs a snack*",
          reading: "*reads a book*",
          reviewing: "*reviewing Meadow*",
        } as Record<string, string>
      )[a.action];
      const typing = a.action === "thinking";
      speech.classList.toggle("typing", typing);
      if (speech.dataset.activity !== a.action) {
        speech.dataset.activity = a.action;
        speech.dataset.until = String(time + 4200);
      }
      const words = typing
        ? "Typing…"
        : a.thought || (time < Number(speech.dataset.until) ? action : "");
      speech.hidden = !words || x < 0 || x > w || y < 0 || y > h;
      if (!speech.hidden) {
        speech.classList.toggle("aside-action", !typing && !a.thought);
        const msg = speech.querySelector("span")!;
        if (typing) {
          if (!msg.querySelector("i")) {
            msg.replaceChildren(
              ...[1, 2, 3].map(() => document.createElement("i")),
            );
            msg.setAttribute("aria-label", "Preparing reply");
            const progress = document.createElement("small");
            progress.textContent =
              r === 2 ? "Checking notes" : "Preparing reply";
            msg.prepend(progress);
          }
        } else if (msg.textContent !== words) {
          msg.removeAttribute("aria-label");
          msg.textContent = words;
          msg.parentElement!.scrollTop = 0;
        }
        const half = speech.offsetWidth / 2 + 8;
        const bx = Phaser.Math.Clamp(
          x,
          Math.min(half, w / 2),
          Math.max(w - half, w / 2),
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
        const below = by < height + 64;
        speech.classList.toggle("below", below);
        if (below) by = Math.min(h - 70, y + 38 + height);
        by = Math.max(height + 6, by);
        {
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
    transparent: true,
    scene: [OfficeScene],
    pixelArt: true,
    scale: { mode: Phaser.Scale.RESIZE },
    input: { keyboard: false },
    fps: { target: 165, forceSetTimeOut: false, smoothStep: false },
    audio: { noAudio: true },
  });
}

export function positionHint(el: HTMLElement, x: number, y: number) {
  const w = el.offsetWidth,
    h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + "px";
  el.style.top =
    Math.max(8, y + 20 + h < innerHeight - 8 ? y + 20 : y - h - 16) + "px";
}
