export type Zone = "meeting" | "desks" | "research" | "pantry" | "lounge";
type Point = { x: number; y: number };

export const places: Record<Zone, { label: string }> = {
  meeting: { label: "meeting room" },
  desks: { label: "studio" },
  research: { label: "research area" },
  pantry: { label: "pantry" },
  lounge: { label: "collaboration room" },
};
export function destination(text: string): Zone | "home" | undefined {
  if (/\b(?:don['’]t|do not|not|never|avoid|won['’]t|can['’]t)\b/i.test(text))
    return;
  if (/\b(?:come|(?:come|gather|join us)\s+over|gather|meet me|join me)\s+here\b/i.test(text))
    return "meeting";
  if (/\b(?:go|head|walk|return)\s+(?:back\s+)?home\b/i.test(text))
    return "home";
  const request = text.match(
    /\b(?:meet(?: me| us)?|gather|join(?: me| us)?|come|head|go|move|walk|return|back|let['’]s meet)\s+(?:(?:back|over)\s+)?(?:to|at|in|by|into|around)\s+(?:(?:the|your|our|my|a)\s+)?(.+)/i,
  );
  if (!request) return;
  const where = request[1].replace(/^(?:their|his|her|your)\s+/i, "").replace(/^respective\s+/i, "");
  if (/^(?:offices?|own\s+(?:desks?|workstations?|seats?|offices?)|assigned\s+(?:desks?|seats?|work\s*areas?)|work\s*areas?)\b/i.test(where))
    return "home";
  if (/^(?:meeting|conference|board\s?room|table)\b/i.test(where))
    return "meeting";
  if (/^(?:desk|workstation|seat)s?\b|^(?:work|studio)\b/i.test(where))
    return "desks";
  if (/^(?:lab|research|library)\b/i.test(where)) return "research";
  if (/^(?:kitchen|coffee|pantry|café|cafe)\b/i.test(where)) return "pantry";
  if (/^(?:lounge|collab|collaboration|sofa|couch)\b/i.test(where))
    return "lounge";
}

// A roster slot owns the same chair in each room, even during concurrent requests.
const chairs: Record<Zone, number[][]> = {
  meeting: [
    [4, 7],
    [5, 7],
    [7, 7],
    [8, 7],
    [4, 3],
    [5, 3],
    [7, 3],
  ],
  desks: [
    [17, 6],
    [22, 6],
    [14, 4],
    [25, 4],
    [15, 8],
    [19, 8],
    [24, 8],
  ],
  research: [
    [28, 4],
    [35, 4],
    [32, 8],
    [31, 6],
    [37, 6],
    [29, 8],
    [36, 8],
  ],
  pantry: [
    [10, 17],
    [13, 22],
    [1, 22],
    [3, 22],
    [10, 22],
    [12, 17],
    [8, 17],
  ],
  lounge: [
    [32, 22],
    [33, 22],
    [24, 18],
    [26, 18],
    [28, 18],
    [35, 22],
    [31, 17],
  ],
};
export function seat(zone: Zone, index: number): Point {
  const [x, y] = chairs[zone][index];
  return { x, y };
}
export function facing({ x, y }: Point): "up" | "down" | "left" | "right" {
  if (y === 6 || (y === 4 && x >= 13))
    return [14, 22].includes(x) ? "right" : "left";
  if (y === 7 || y === 2 || (y === 17 && x < 15) || (y === 22 && x > 15))
    return "up";
  if (y === 22) return [1, 10].includes(x) ? "right" : "left";
  if (y === 23) return x === 24 ? "right" : "left";
  return "down";
}
export function clear(x: number, y: number) {
  if (x < 1 || x > 38 || y < 2 || y > 24) return false;
  if (y === 9 || y === 10) return [6, 19, 20, 33].includes(x);
  if (y < 9) {
    if (x === 13 || x === 27) return false;
    if (x < 13)
      return (
        !(x >= 3 && x <= 9 && y >= 4 && y <= 6) &&
        !(y <= 3 && (x === 1 || x === 11))
      );
    if (y < 3 || (y === 3 && x >= 35)) return false;
    if (y === 4 || y === 5) return ![15, 24, 29, 34].includes(x);
    if (y === 6) return ![16, 23, 30, 36].includes(x);
    if (y >= 7 && [14, 26, 38].includes(x)) return false;
  }
  if (y === 11 && [12, 27].includes(x)) return false;
  if (y >= 14 && y <= 16) return x === 6 || x === 21;
  if (y >= 17) {
    if (x === 15) return false;
    if (x < 15)
      return (
        !(y >= 21 && y <= 23 && [2, 11, 12].includes(x)) &&
        !(y >= 23 && [1, 13].includes(x))
      );
    if (x >= 31 && y >= 18 && y <= 21) return false;
    if (x >= 23 && x <= 29 && y <= 18) return false;
    if (x <= 21 && y >= 21) return false;
    if (x >= 25 && x <= 28 && y >= 22 && y <= 23) return false;
    if (y >= 23 && [30, 38].includes(x)) return false;
  }
  return true;
}
const seats = new Set(
  Object.values(chairs)
    .flat()
    .map(([x, y]) => y * 40 + x),
);
export function route(from: Point, to: Point, _index: number): Point[] {
  const start = from.y * 40 + from.x,
    end = to.y * 40 + to.x;
  const q = [start],
    prev = new Map([[start, start]]);
  for (let i = 0; i < q.length; i++) {
    const k = q[i];
    if (k === end) break;
    for (const next of [k - 40, k + 40, k - 1, k + 1]) {
      if (prev.has(next)) continue;
      const x = next % 40,
        y = Math.floor(next / 40);
      if (next !== end && (!clear(x, y) || seats.has(next))) continue;
      prev.set(next, k);
      q.push(next);
    }
  }
  if (!prev.has(end)) return [];
  const result: Point[] = [];
  for (let k = end; k !== start; k = prev.get(k)!)
    result.unshift({ x: k % 40, y: Math.floor(k / 40) });
  return result;
}
export function advance(agent: Point & { direction: string }, path: Point[]) {
  const next = path[0];
  if (!next) return;
  const dx = Math.sign(next.x - agent.x);
  const dy = Math.sign(next.y - agent.y);
  agent.direction = dx ? (dx < 0 ? "left" : "right") : dy < 0 ? "up" : "down";
  agent.x += dx;
  agent.y += dy;
  if (agent.x === next.x && agent.y === next.y) path.shift();
}

export function recipients(
  text: string,
  team: { id: string; name: string }[],
  moving: boolean,
  previous?: string,
): string[] {
  const words = text.toLowerCase().split(/[^\p{L}\d_-]+/u);
  const named = team
    .filter((person) => words.includes(person.name.toLowerCase()))
    .map((person) => person.id);
  if (named.length) return named;
  if (/\b(anyone else|anybody else|who else|the others|rest of (?:you|the team))\b/i.test(text))
    return team.filter(p=>p.name!==previous).map(p=>p.id);
  if (/\b(everybody|everyone|all of you|each of you|whole team|entire team|team members|you all|team[ -]?(?:status|update|check.in)|from (?:the )?team|all hands)\b/i.test(text))return team.map(p=>p.id);
  if (
    moving ||
    /^(?:hey |hi |hello )?(?:everyone|team|both of you)\b/i.test(text)
  )
    return team.map((person) => person.id);
  for (const [id, pattern] of [
    ["maya", /\b(?:design|typography|layout|mockup)\b/i],
    ["nia", /\b(?:qa|tests?|regression)\b/i],
    ["leo", /\b(?:infrastructure|server|docker|deployment)\b/i],
  ] as const)
    if (team.some((a) => a.id === id) && pattern.test(text)) return [id];
  if (
    /\b(?:product|roadmap|prioriti[sz]e|strategy|metrics|pricing|users?)\b/i.test(
      text,
    )
  )
    return ["bob"];
  if (
    /\b(?:code|swift|engineering|debug|bug|build|implement|test)\b/i.test(text)
  )
    return ["alice"];
  return [team.find((person) => person.name === previous)?.id ?? "alice"];
}
