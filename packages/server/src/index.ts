import { resolve } from 'node:path';
import express from 'express';
import { Server } from 'colyseus';
import { createServer } from 'http';
import {companies} from './companies';
import { OfficeRoom } from './rooms/OfficeRoom';

// Setup Express
const app = express();
app.use(express.json());
app.use(express.static(resolve(__dirname,'../../ui/dist')));
app.get('/healthz', (_req,res)=>res.json({ok:true}));

app.get('/api/offices', (_req,res)=>res.json(companies.list()));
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
