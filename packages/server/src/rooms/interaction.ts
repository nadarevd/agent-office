export type Zone = 'meeting' | 'desks' | 'research' | 'pantry' | 'lounge';
type Point = { x: number; y: number };

export const places: Record<Zone, { label: string; x: number[]; y: number }> = {
    meeting: { label: 'meeting room', x: [5, 10, 4, 11, 6, 9, 7], y: 8 },
    desks: { label: 'desks', x: [17, 22, 16, 23, 18, 21, 19], y: 8 },
    research: { label: 'research area', x: [30, 35, 29, 36, 31, 34, 32], y: 8 },
    pantry: { label: 'pantry', x: [6, 10, 5, 11, 7, 9, 8], y: 20 },
    lounge: { label: 'lounge', x: [21, 26, 20, 27, 22, 25, 23], y: 20 },
};

export function destination(text: string): Zone | undefined {
    if (/\b(?:don['’]t|do not|not|never|avoid|won['’]t|can['’]t)\b/i.test(text)) return;
    const request = text.match(/\b(?:meet(?: me| us)?|gather|join(?: me| us)?|come|head|go|move|walk|return|back|let['’]s meet)\s+(?:(?:back|over)\s+)?(?:to|at|in|by|into|around)\s+(?:(?:the|your|our|my|a)\s+)?(.+)/i);
    if (!request) return;
    const where = request[1];
    if (/^(?:meeting|conference|board\s?room|table)\b/i.test(where)) return 'meeting';
    if (/^(?:desk|workstation|seat)s?\b|^(?:work|studio)\b/i.test(where)) return 'desks';
    if (/^(?:lab|research|library)\b/i.test(where)) return 'research';
    if (/^(?:kitchen|coffee|pantry|café|cafe)\b/i.test(where)) return 'pantry';
    if (/^(?:lounge|collab|collaboration|sofa|couch)\b/i.test(where)) return 'lounge';
}

export function seat(zone: Zone, index: number): Point {
    const { x, y } = places[zone];
    return { x: x[index], y };
}

// A single crossing in the central aisle keeps avatars out of the furniture.
export function route(from: Point, to: Point, index: number): Point[] {
    if (from.x === to.x && from.y === to.y) return [];
    const y = 11 + (index % 2);
    const door = (point: Point) => point.y === 20 ? (point.x < 15 ? 6 : 21) : point.x;
    const exit = door(from);
    const entry = door(to);
    const path = [from, { x: exit, y: from.y }];
    if (exit !== entry) path.push({ x: exit, y }, { x: entry, y });
    path.push({ x: entry, y: to.y }, to);
    return path.filter((point, i) => i && (path[i - 1].x !== point.x || path[i - 1].y !== point.y));
}

export function advance(agent: Point & { direction: string }, path: Point[]) {
    const next = path[0];
    if (!next) return;
    const dx = Math.sign(next.x - agent.x);
    const dy = Math.sign(next.y - agent.y);
    agent.direction = dx ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    agent.x += dx;
    agent.y += dy;
    if (agent.x === next.x && agent.y === next.y) path.shift();
}

export function recipients(text: string, team: { id: string; name: string }[], moving: boolean, previous?: string): string[] {
    const words = text.toLowerCase().split(/[^\p{L}\d_-]+/u);
    const named = team.filter(person => words.includes(person.name.toLowerCase())).map(person => person.id);
    if (named.length) return named;
    if (moving || /^(?:hey |hi |hello )?(?:everyone|team|both of you)\b/i.test(text)) return team.map(person => person.id);
    if (/\b(?:product|roadmap|prioriti[sz]e|strategy|metrics|pricing|users?)\b/i.test(text)) return ['bob'];
    if (/\b(?:code|swift|engineering|debug|bug|build|implement|test)\b/i.test(text)) return ['alice'];
    return [team.find(person => person.name === previous)?.id ?? 'alice'];
}
