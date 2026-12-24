import { resolve } from 'node:path';
import express from 'express';
import { Server } from 'colyseus';
import { createServer } from 'http';
import {companies} from './companies';
import { OfficeRoom } from './rooms/OfficeRoom';
import { inspectRepository, repositories } from './sourceControl';

// Setup Express
const app = express();
app.use(express.json());
app.use(express.static(resolve(__dirname,'../../ui/dist')));
app.get('/healthz', (_req,res)=>res.json({ok:true}));

app.get('/api/offices', (_req,res)=>res.json(companies.list()));
let activeGitReads = 0;
app.post('/api/source-control', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.headers.origin !== origin || !req.is('application/json')) return res.sendStatus(403);
    const { company, repo, ...query } = req.body ?? {};
    if (!companies.list().some(entry => entry.id === company)) return res.sendStatus(404);
    const root = process.env.OFFICE_REPOS_ROOT;
    if (!root) return res.json({ repositories: [] });
    if (activeGitReads >= 6) return res.status(429).json({ error: 'Git is busy. Try again shortly.' });
    activeGitReads++;
    try {
        if (typeof repo !== 'string') return res.json({ repositories: await repositories(root, company) });
        const result = await inspectRepository(root, company, repo, query);
        return result ? res.json(result) : res.sendStatus(404);
    } catch {
        return res.status(503).json({ error: 'Office could not read this checkout or the diff is too large.' });
    } finally {
        activeGitReads--;
    }
});
app.post('/api/offices', (req,res)=>{
    if(req.headers.origin !== origin || !req.is('application/json')) return res.sendStatus(403);
    try {return res.status(201).json(companies.create(req.body?.name))}
    catch {return res.status(400).json({error:'Choose a unique name of up to 36 characters. Maximum 12 companies.'})}
});

// Create HTTP and Colyseus server
const httpServer = createServer(app);
const colyseusServer = new Server({
    server: httpServer,
});

// Define Rooms
colyseusServer.define('office', OfficeRoom).filterBy(['company']);

// Start listening
const PORT = Number(process.env.PORT || 4187);
const origin = process.env.OFFICE_ORIGIN || 'http://127.0.0.1:'+PORT;
httpServer.prependListener('upgrade', (req,socket) => {
    if (req.headers.origin !== origin) socket.destroy();
});
colyseusServer.listen(PORT, process.env.OFFICE_CONTAINER === '1' ? '0.0.0.0' : '127.0.0.1').then(() => {
    console.log(`[Server] AgentOffice Engine listening on ws://localhost:${PORT}`);
});
