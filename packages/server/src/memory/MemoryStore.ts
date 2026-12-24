import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import { MemoryEntry } from '@agent-office/core';

export interface ChatLine {
    sender: string;
    text: string;
}

function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) return 0;
    let dot = 0, magA = 0, magB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i]; magA += a[i] * a[i]; magB += b[i] * b[i];
    }
    return dot / (Math.sqrt(magA) * Math.sqrt(magB) || 1);
}

export class MemoryStore {
    private db?: Database;
    private ollamaUrl: string;

    constructor(ollamaUrl: string = 'http://localhost:11434') {
        this.ollamaUrl = ollamaUrl;
    }

    async initialize(dbPath: string = './data/office-memory.db') {
        // Ensure data directory exists
        const { mkdir } = await import('fs/promises');
        const path = await import('path');
        await mkdir(path.dirname(dbPath), { recursive: true });

        this.db = await open({
            filename: dbPath,
            driver: sqlite3.Database
        });

        await this.db.exec(`
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                agent_id TEXT NOT NULL,
                content TEXT NOT NULL,
                type TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                importance REAL NOT NULL DEFAULT 0.5,
                embedding TEXT,
                session_id TEXT,
                created_at TEXT DEFAULT (datetime('now'))
            );
            CREATE INDEX IF NOT EXISTS idx_memories_agent ON memories(agent_id);
            CREATE INDEX IF NOT EXISTS idx_memories_importance ON memories(importance DESC);

            CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT NOT NULL,avatar INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS staff (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS office_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                kind TEXT NOT NULL,
                content TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS office_chat (
                id INTEGER PRIMARY KEY,
                sender TEXT NOT NULL,
                text TEXT NOT NULL,
                created_at TEXT DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                assigned_to TEXT,
                status TEXT DEFAULT 'pending',
                created_at TEXT DEFAULT (datetime('now')),
                completed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS office_layout (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                layout_json TEXT NOT NULL,
                name TEXT NOT NULL DEFAULT 'default',
                updated_at TEXT DEFAULT (datetime('now'))
            );
        `);

        await this.db.exec('CREATE INDEX IF NOT EXISTS memory_lookup ON memories(agent_id, timestamp)');
        try { await this.db.exec('ALTER TABLE tasks ADD COLUMN result TEXT'); }
        catch (e) { if (!String(e).includes('duplicate column')) throw e; }
        try { await this.db.exec('ALTER TABLE tasks ADD COLUMN reported_by TEXT'); }
        catch (e) { if (!String(e).includes('duplicate column')) throw e; }
        // Migration: add embedding column to existing databases
        try {
            await this.db.exec('ALTER TABLE memories ADD COLUMN embedding TEXT');
        } catch {
            // Column already exists — ignore
        }

        console.log('[MemoryStore] SQLite initialized at', dbPath);
    }

    // --- Embedding Generation ---

    private async generateEmbedding(text: string): Promise<number[] | null> {
        if (!process.env.OFFICE_EMBED_MODEL) return null;
        try {
            const res = await fetch(`${this.ollamaUrl}/api/embeddings`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: process.env.OFFICE_EMBED_MODEL, prompt: text })
            });
            const data = await res.json();
            return data.embedding || null;
        } catch {
            return null;
        }
    }

    // --- Memory Operations ---

    async saveMemory(agentId: string, entry: MemoryEntry, sessionId?: string): Promise<void> {
        if (!this.db) return;
        if (await this.db.get('SELECT 1 FROM memories WHERE agent_id=? AND timestamp=? AND content=?',[agentId,entry.timestamp,entry.content])) return;
        // Generate embedding for semantic search (async, non-blocking)
        let embeddingStr: string | null = null;
        if (entry.importance >= 0.5) {
            const embedding = await this.generateEmbedding(entry.content);
            if (embedding) embeddingStr = JSON.stringify(embedding);
        }
        await this.db.run(
            'INSERT INTO memories (agent_id, content, type, timestamp, importance, embedding, session_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [agentId, entry.content, entry.type, entry.timestamp, entry.importance, embeddingStr, sessionId || null]
        );
    }

    async saveMemories(agentId: string, entries: MemoryEntry[], sessionId?: string): Promise<void> {
        for (const entry of entries) {
            await this.saveMemory(agentId, entry, sessionId);
        }
    }

    async loadMemories(agentId: string, limit: number = 20): Promise<MemoryEntry[]> {
        if (!this.db) return [];
        const rows = await this.db.all(
            'SELECT content, type, timestamp, importance FROM memories WHERE agent_id = ? ORDER BY timestamp DESC, id DESC LIMIT ?',
            [agentId, limit]
        );
        return rows.reverse().map((r: any) => ({
            content: r.content,
            type: r.type,
            timestamp: r.timestamp,
            importance: r.importance
        }));
    }

    async semanticSearch(agentId: string, query: string, topK: number = 5): Promise<MemoryEntry[]> {
        if (!this.db) return [];
        const queryEmbedding = await this.generateEmbedding(query);
        if (!queryEmbedding) return this.loadMemories(agentId, topK); // Fallback to recency

        const rows = await this.db.all(
            'SELECT content, type, timestamp, importance, embedding FROM memories WHERE agent_id = ? AND embedding IS NOT NULL',
            [agentId]
        );

        const scored = rows.map((r: any) => {
            const emb = JSON.parse(r.embedding);
            const score = cosineSimilarity(queryEmbedding, emb);
            return { content: r.content, type: r.type, timestamp: r.timestamp, importance: r.importance, score };
        }).sort((a, b) => b.score - a.score);

        return scored.slice(0, topK).map(s => ({
            content: s.content,
            type: s.type,
            timestamp: s.timestamp,
            importance: s.importance
        }));
    }

    async profiles(){
        return this.db!.all<{id:string,name:string,role:string,avatar:number}[]>('SELECT * FROM profiles')
    }
    async saveProfile(id:string,name:string,role:string,avatar:number){
        await this.db!.run('INSERT OR REPLACE INTO profiles(id,name,role,avatar) VALUES(?,?,?,?)',[id,name,role,avatar])
    }
    async staff(){
        return this.db!.all<{id:string,name:string,role:string}[]>('SELECT * FROM staff ORDER BY rowid')
    }

    async hire(id:string,name:string,role:string,avatar?:number){
        if(avatar!==undefined)await this.saveProfile(id,name,role,avatar);
        await this.db!.run('INSERT INTO staff(id,name,role) VALUES (?,?,?)',[id,name,role]);
    }

    async notes() {
        return await this.db!.all<{id:number,kind:string,content:string,active:number,created_at:string}[]>(
            'SELECT * FROM office_notes ORDER BY active DESC, id DESC LIMIT 200'
        );
    }

    async pin(kind: string, content: string) {
        const result = await this.db!.run(
            'INSERT INTO office_notes(kind, content) SELECT ?, ? WHERE (SELECT COALESCE(SUM(length(content)+24),0) FROM office_notes WHERE active=1) + length(?) + 24 <= 3000',
            [kind, content, content]
        );
        return Boolean(result.changes);
    }

    async archive(id: number) {
        await this.db!.run('UPDATE office_notes SET active=0 WHERE id=?', [id]);
    }

    async saveChat({ sender, text }: ChatLine) {
        await this.db?.run('INSERT INTO office_chat (sender, text) VALUES (?, ?)', [sender, text]);
    }

    async recentChat(): Promise<ChatLine[]> {
        if (!this.db) return [];
        const rows = await this.db.all<ChatLine[]>('SELECT sender, text FROM office_chat ORDER BY id DESC LIMIT 80');
        return rows.reverse();
    }

    // --- Task Operations ---

    async createTask(title: string, assignedTo?: string): Promise<number> {
        if (!this.db) return -1;
        const result = await this.db.run(
            'INSERT INTO tasks (title, assigned_to) VALUES (?, ?)',
            [title, assignedTo || null]
        );
        return result.lastID || -1;
    }

    async getTasks(): Promise<any[]> {
        if (!this.db) return [];
        return this.db.all('SELECT * FROM tasks ORDER BY id DESC LIMIT 50');
    }

    async assignTask(taskId: number, agentId: string): Promise<void> {
        if (!this.db) return;
        await this.db.run('UPDATE tasks SET assigned_to = ?, status = ? WHERE id = ?', [agentId, 'in_progress', taskId]);
    }

    async report(id:number, status:string, result:string) {
        await this.db?.run('UPDATE tasks SET status=?, result=?, reported_by=assigned_to WHERE id=?',[status,result,id]);
    }

    async handOffResearch(id: number, researcher: string, designer: string, result: string) {
        const update = await this.db?.run(
            "UPDATE tasks SET assigned_to = ?, status = 'review', result = ?, reported_by = ? WHERE id = ? AND assigned_to = ? AND status = 'in_progress'",
            [designer, result, researcher, id, researcher]
        );
        if (update?.changes !== 1) throw Error('Research task is no longer assigned to Olivia');
    }

    async completeTask(taskId: number): Promise<void> {
        if (!this.db) return;
        await this.db.run("UPDATE tasks SET status = 'completed', completed_at = datetime('now') WHERE id = ?", [taskId]);
    }

    // --- Layout Operations ---

    async saveLayout(name: string, layoutJson: string): Promise<void> {
        if (!this.db) return;
        const existing = await this.db.get('SELECT id FROM office_layout WHERE name = ?', [name]);
        if (existing) {
            await this.db.run("UPDATE office_layout SET layout_json = ?, updated_at = datetime('now') WHERE name = ?", [layoutJson, name]);
        } else {
            await this.db.run('INSERT INTO office_layout (name, layout_json) VALUES (?, ?)', [name, layoutJson]);
        }
    }

    async loadLayout(name: string = 'default'): Promise<any | null> {
        if (!this.db) return null;
        const row = await this.db.get('SELECT layout_json FROM office_layout WHERE name = ?', [name]);
        return row ? JSON.parse(row.layout_json) : null;
    }

    async close(): Promise<void> {
        if (this.db) await this.db.close();
    }
}
