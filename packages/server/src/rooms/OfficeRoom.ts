import {companies,teamFor} from '../companies';
import {workerFor} from '../worker';
import { Room, Client } from 'colyseus';
import { OfficeState } from '../schema/OfficeState';
import { Agent, Office, OfficeConfig, ConversationMessage, CompletionRequest } from '@agent-office/core';
import {adapter,models,provider,knowledge} from '../runtime';
import { ToolExecutor } from '../tools/ToolExecutor';
import { MemoryStore, ChatLine } from '../memory/MemoryStore';

import { advance, destination, places, recipients, route, seat } from './interaction';

interface ChatTurn {
    id: string;
    text: string;
    prior: ChatLine[];
}

// A tag itself may span several deltas. Withhold an unfinished tag in previews.
function publicReply(raw: string, preview = false) {
    const visible = raw.replace(/<(think|thinking|analysis|reasoning)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '');
    return (preview ? visible.replace(/<[^>]*$/, '') : visible).trim();
}

interface HighlightEvent {
    type: string;
    title: string;
    body: string;
    agentId?: string | null;
    scenario: string;
    time: string;
}

interface RelationshipEdge {
    a: string;
    b: string;
    score: number;
    status: 'alliance' | 'neutral' | 'rivalry';
    updatedAt: string;
}

export class OfficeRoom extends Room<OfficeState> {
    private static open=new Set<string>();
    private company!:ReturnType<typeof companies.get>;
    private workerState='';
    private reviewContext='';
    private nextBreak=Date.now()+28000;
    private breakIndex=0;
    private workerAgent='';
    private home(id:string){
        const index=Array.from(this.coreAgents.keys()).indexOf(id);
        const homes=['desks','desks','lounge','research','research','pantry','lounge'] as const;
        return seat(homes[index],index);
    }
    private takeBreak(now:number){
        if(this.resting){
            const {id,until,activity}=this.resting;
            const agent=this.state.agents.get(id)!;
            if(this.running.has(id)||this.thinkingLocks.get(id)||agent.currentTask||id===this.workerAgent){
                if(agent.action===activity)agent.action=id===this.workerAgent?'reviewing':'idle';
                this.resting=undefined;
                return;
            }
            if(this.paths.has(id))return;
            if(now<until){agent.action=activity;return}
            this.paths.set(id,route(agent,this.home(id),Array.from(this.coreAgents.keys()).indexOf(id)));
            agent.action='walk';
            this.resting=undefined;
            return;
        }
        if(!this.clients.length||now<this.nextBreak||this.paths.size||this.turns.length||this.steps.size)return;
        this.nextBreak=now+52000;
        const ids=Array.from(this.coreAgents.keys());
        const index=this.breakIndex++%ids.length;
        const id=ids[index],a=this.state.agents.get(id)!;
        const home=this.home(id);
        if(a.action!=='idle'||a.currentTask||a.thought||a.x!==home.x||a.y!==home.y||id===this.workerAgent)return;
        const coffee=home.y===20?home.x>15:this.breakIndex%2===1;
        const target=seat(coffee?'pantry':'lounge',index);
        this.resting={id,until:now+19000,activity:coffee?'coffee':'reading'};
        this.paths.set(id,route(a,target,index));
        a.action='walk';
    }
    private resting?:{id:string;until:number;activity:string};

    maxClients = 100;
    private office!: Office;
    private paths = new Map<string, ReturnType<typeof route>>();
    private speakingUntil = new Map<string, number>();
    private history: ChatLine[] = [];
    private notes: Awaited<ReturnType<MemoryStore['notes']>> = [];
    private context() {
        return ['Company: '+this.company.name,knowledge(this.company.root),this.reviewContext, ...this.notes.filter(n=>n.active).map(n=>n.kind + ': ' + n.content)].join('\n');
    }
    private synced = new WeakSet<Client>();
    private turns: ChatTurn[] = [];
    private coreAgents: Map<string, Agent> = new Map();
    private thinkingLocks: Map<string, boolean> = new Map();
    private steps = new Set<string>();
    private running = new Set<string>();

    private toolExecutor = new ToolExecutor();
    private memoryStore = new MemoryStore();
    private sessionId = `session_${Date.now()}`;
    private currentScenario = 'Free Play';
    private highlights: HighlightEvent[] = [];
    private chaosHistory: Array<{ event: string; label: string; time: string }> = [];
    private relationships: Map<string, RelationshipEdge> = new Map();
    private audienceVotes: Record<string, number> = {};
    private currentLayout: any[] = [];

    async onCreate(options: any) {
        this.company = companies.get(options.company ?? 'meadow');
        if(OfficeRoom.open.has(this.company.id)) throw Error('Company already open');
        OfficeRoom.open.add(this.company.id);
        try { await this.initializeCompany(); }
        catch(error){OfficeRoom.open.delete(this.company.id);throw error}
    }
    onAuth(_client:Client,options:any){
        return (options?.company ?? 'meadow') === this.company.id;
    }
    private async initializeCompany(){
        this.autoDispose = false;
        this.setState(new OfficeState());

        // Initialize memory store
        await this.memoryStore.initialize(this.company.root+'/office-memory.db');

        this.history = await this.memoryStore.recentChat();
        this.notes = await this.memoryStore.notes();
        const config: OfficeConfig = {
            name: this.company.name,
            grid: { width: 40, height: 26, tileSize: 16 },
            rooms: [],
            furniture: [],
            spawnPoints: [{ x: 10, y: 10 }],
            zones: []
        };
        this.office = new Office(config);

        // Setup Core Agents with AI capabilities
        const setupCoreAgent = async (id: string, name: string, role: string) => {
            this.state.createAgent(id, name);
            const state = this.state.agents.get(id);
            if(state){
                const homes = ['desks','desks','lounge','research','research','pantry','lounge'] as const;
                const slot=this.coreAgents.size;
                Object.assign(state,seat(homes[slot],slot));
            }

            const coreAgent = new Agent({
                id, name, role, avatar: 'sprite.png',
                inference: {
                    provider: provider as 'ollama' | 'openai',
                    model: models.round,
                    systemPrompt: `You are ${name}, a ${role} in a virtual office. Be social, do your work, and collaborate with colleagues. Keep thoughts SHORT.`,
                },
                personality: {
                    traits: { openness: 0.8, conscientiousness: 0.9, extraversion: 0.6, agreeableness: 0.7, neuroticism: 0.1 },
                    communicationStyle: role === 'Engineer' ? 'technical' : 'casual',
                    workHours: { start: '09:00', end: '17:00' },
                    breakFrequency: 120
                },
                capabilities: [
                    { name: 'web_search', description: 'Search the web for information' },
                    { name: 'write_note', description: 'Write a note or memo' },
                    { name: 'create_task', description: 'Create a task and assign it to yourself or another agent' },
                    { name: 'hire_agent', description: 'Hire a new team member (intern, developer, designer). Params: { name: string, role: string }' }
                ],
                memory: { shortTermLimit: 50 }
            });

            coreAgent.setInferenceAdapter(adapter);
            await coreAgent.initialize();

            // Load persistent memories from previous sessions
            const previousMemories = (await this.memoryStore.loadMemories(id, 20)).filter(m => m.type !== 'thought');
            if (previousMemories.length > 0) {
                coreAgent.loadMemories(previousMemories);
                console.log(`[${name}] Loaded ${previousMemories.length} memories from previous sessions`);
            }

            this.coreAgents.set(id, coreAgent);
            this.thinkingLocks.set(id, false);
        };

        const initial=teamFor(this.company.id);
        for(const [id,name,role] of initial)await setupCoreAgent(id,name,role);
        for(const member of await this.memoryStore.staff())await setupCoreAgent(member.id,member.name,member.role);
        const roster=()=>Object.fromEntries(Array.from(this.coreAgents,([id,a])=>[id,a.config.role]));
        let hiring=false;
        this.onMessage('hire',async(client,m)=>{
            const name=typeof m?.name==='string'?m.name.trim():'';
            const role=typeof m?.role==='string'?m.role.trim():'';
            const id=name.toLowerCase();
            if(hiring || this.coreAgents.size>=7 || !/^[a-zA-Z]{2,16}$/.test(name) || !role || role.length>48 || this.coreAgents.has(id) || ['user','system','team','constructor','everyone'].includes(id)){
                client.send('staff-error','Use a unique first name and role. Up to seven teammates.');return;
            }
            hiring=true;
            try{
              await this.memoryStore.hire(id,name,role);
              await setupCoreAgent(id,name,role);
              this.rebuildRelationshipGraph();
              this.broadcast('roster',roster());
            }catch{client.send('staff-error','Could not add teammate. Refresh and retry.')}
            finally{hiring=false}
        });
        const worker=workerFor(this.company.id,this.company.root);
        const syncWorker=()=>{
            if(!worker)return;
            const state=worker.status(),snapshot=JSON.stringify(state);
            if(this.workerState===snapshot)return;
            this.workerState=snapshot;
            const active=({fetching:'leo',checking:'nia',triage:'bob',investigating:'nia',implementing:'alice',testing:'nia'} as Record<string,string>)[state.phase]||'';
            if(this.workerAgent && this.workerAgent!==active){
                const prev=this.state.agents.get(this.workerAgent);
                if(prev?.action==='reviewing')prev.action='idle';
            }
            this.workerAgent=active;
            const reviewer=this.state.agents.get(active);
            if(reviewer && reviewer.action==='idle')reviewer.action='reviewing';
            this.reviewContext=state.reports[0]?'Static review evidence only, not a build or a test run: '+JSON.stringify({fix:state.candidate&&{status:state.candidate.status,failed:state.candidate.failed,checks:state.candidate.count},report:state.reports[0]}).slice(0,1900):'';
            this.broadcast('worker',state);
        };
        if(worker){
            syncWorker();
            this.clock.setInterval(syncWorker,5000);
            this.onMessage('worker', (client,action)=>{
                try{worker.command(action);syncWorker();client.send('worker',worker.status())}
                catch{client.send('worker-error','Worker unavailable. Please retry.')}
            });
        }
        this.rebuildRelationshipGraph();
        const savedLayout = await this.memoryStore.loadLayout('default');
        this.currentLayout = Array.isArray(savedLayout) ? savedLayout : [];

        // ─── MESSAGE HANDLERS ───

        this.onMessage('command', (client, message) => {
            console.log(`Command from ${client.sessionId}:`, message);
        });

        this.onMessage('chat', (client, message) => {
            if(typeof message?.text !== 'string' || !message.text.trim() || message.text.length>1500) return;
            if(worker && /^(?:please )?(?:run|start) (?:the |a )?meadow (?:review|scan|check)[.!]?$/i.test(message.text.trim())){
                this.publish({sender:'User',text:message.text.trim()});
                try{
                    const status=worker.command('review');
                    syncWorker();
                    this.speak('nia',status.paused?'Review queued. Resume checks in Tasks to run it.':'Review queued on the Mac. You can follow it in Tasks.');
                }catch{this.speak('nia','I couldn’t queue a review. Check the worker connection.')}
                return;
            }
            this.receiveChat(message.text.trim(), client);
        });

        this.onMessage('start-scenario', (client, message) => {
            const scenarioName = String(message?.scenario || 'Free Play');
            this.currentScenario = scenarioName;
            this.applyScenarioKickoff(scenarioName);
        });

        this.onMessage('trigger-chaos', (client, message) => {
            const eventName = String(message?.event || 'minor_outage');
            this.applyChaosEvent(eventName);
        });

        this.onMessage('note', async (client, message) => {
            try {
                if (message?.action === 'pin' && ['Project','Preference','Decision'].includes(message.kind)
                    && typeof message.content === 'string' && message.content.trim() && message.content.length <= 500) {
                    if (!await this.memoryStore.pin(message.kind, message.content.trim())) {
                        client.send('note-status', 'Notes are full. Archive an older note to make space.');
                        return;
                    }
                } else if (message?.action === 'archive' && Number.isSafeInteger(message.id)) {
                    await this.memoryStore.archive(message.id);
                } else return;
                this.notes = await this.memoryStore.notes();
                this.broadcast('notes', this.notes);
                if (message.action === 'pin') client.send('note-status', '');
            } catch {
                client.send('note-status', 'Could not update team notes. Please retry.');
            }
        });
        this.onMessage('sync',async client=>{
            if (!this.synced.has(client)) {
                this.synced.add(client);
                client.send('chat-history', this.history);
            }
            client.send('roster',roster());
            if(worker)client.send('worker',worker.status());
            client.send('notes', this.notes);
            client.send('runtime',{ model: models.chat, provider, models });
            client.send('tasks-sync',await this.memoryStore.getTasks());
        });
        this.onMessage('step',()=>{
            if(models.round && !this.turns.length && !this.running.size && !Array.from(this.thinkingLocks.values()).some(Boolean) && !this.steps.size) this.steps=new Set(this.coreAgents.keys());
        });
        this.onMessage('assign-task', async (client,message)=>{
            const title=message?.title;
            const preferred=typeof title==='string'?recipients(title,Array.from(this.coreAgents.values(),a=>a.config),false)[0]:undefined;
            const id=message?.agentId || preferred || this.autoAssignAgent();
            const agent=this.coreAgents.get(id), state=this.state.agents.get(id);
            if (!agent || !state || typeof title!=='string' || !title.trim() || title.length>1500) return;
            if (!models.task || this.turns.length || this.running.has(id) || this.thinkingLocks.get(id) || (provider==='ollama' && (this.running.size || Array.from(this.thinkingLocks.values()).some(Boolean)))) {
                client.send('refused',{title,reason:models.task?'Busy. Retry when idle.':'Configure a model first.'}); return;
            }
            this.running.add(id);
            agent.currentTask=state.currentTask=title;
            state.action='work';
            let task=-1;
            try {
                task=await this.memoryStore.createTask(title,id);
                await this.memoryStore.assignTask(task,id);
                this.broadcast('tasks-sync',await this.memoryStore.getTasks());
                const reply=await adapter.complete({model:models.task,messages:[
                    {role:'system',content:'You are '+agent.config.name+', '+agent.config.role+'. Return a concise proposal for Denis. You cannot run code, access repositories or ship changes. Never claim you did. Project notes: '+this.context()},
                    {role:'user',content:JSON.stringify({past:agent.getRecentMemories(4),chat:this.history.slice(-4).map(m=>[m.sender,m.text.slice(0,350)]),task:title})}
                ]});
                if(!reply.content.trim()) throw Error('Empty response');
                await this.memoryStore.report(task,'review',reply.content);
                const entry={type:'task_result' as const,content:(title+' — '+reply.content).slice(0,900),timestamp:new Date().toISOString(),importance:0.8};
                agent.addMemory(entry);
                await this.memoryStore.saveMemory(id,entry,this.sessionId);
            } catch {
                if(task>0) await this.memoryStore.report(task,'failed','Check provider, model, context size and connection.');
            } finally {
                this.running.delete(id);
                agent.currentTask=state.currentTask='';
                state.action='idle';
                this.broadcast('tasks-sync',await this.memoryStore.getTasks());
            }
        });

        this.onMessage('save-layout', async (client, message) => {
            const layoutName = message.name || 'default';
            const layout = Array.isArray(message.layout) ? message.layout : [];
            await this.memoryStore.saveLayout(layoutName, JSON.stringify(layout));
            this.currentLayout = layout;
            this.broadcast('layout-sync', { name: layoutName, layout: this.currentLayout });
            this.broadcast('chat', { sender: 'System', text: '✅ Office layout saved!' });
        });

        // Start Simulation Loop
        this.setSimulationInterval((delta) => this.update(delta), 100);
    }

    private publish(line: ChatLine) {
        this.history.push(line);
        if (this.history.length > 80) this.history.shift();
        this.broadcast('chat', line);
        this.memoryStore.saveChat(line).catch(() => {
            this.broadcast('chat', { sender: 'System', text: 'This message could not be saved.' });
        });
    }

    private speak(id: string, text: string) {
        const state = this.state.agents.get(id)!;
        this.publish({ sender: state.name, text });
        // The legacy schema field now carries only visible speech.
        state.thought = text.length > 115 ? text.slice(0, 112).trimEnd() + '…' : text;
        this.speakingUntil.set(id, Date.now() + 12000);
    }

    private receiveChat(text: string, client: Client) {
        const zone = destination(text);
        const team = Array.from(this.coreAgents.values(), a => a.config);
        const previous = this.history.slice().reverse().find(line => team.some(a => a.name === line.sender));
        const ids = recipients(text, team, !!zone, previous?.sender);
        if (!zone && this.turns.length + ids.length > 12) {
            client.send('chat', { sender: 'System', text: 'The team is catching up. Please resend your message shortly.' });
            return;
        }
        const prior = this.history.slice(-6);
        this.publish({ sender: 'User', text });
        if (zone) {
            for (const id of ids) {
                const index = team.findIndex(a => a.id === id);
                const state = this.state.agents.get(id)!;
                if(this.resting?.id===id)this.resting=undefined;
                this.nextBreak=Date.now()+180000;
                const path = route(state, seat(zone, index), index);
                this.paths.set(id, path);
                state.action = path.length ? 'walk' : 'idle';
                const place = places[zone].label;
                if (ids.length === 1) this.speak(id, path.length ? 'On my way to the ' + place + '.' : 'I’m already at the ' + place + '.');
            }
            if (ids.length > 1) {
                const moving = ids.some(id => this.paths.get(id)?.length);
                this.speak(ids[0], (moving ? 'We’re heading to the ' : 'We’re at the ') + places[zone].label + '.');
            }
            return;
        }
        if (!models.chat) {
            this.publish({ sender: 'System', text: 'Configure a chat model to receive replies. Room directions still work.' });
            return;
        }
        for (const id of ids) this.turns.push({ id, text, prior });
    }

    private async answer({ id, text, prior }: ChatTurn) {
        const agent = this.coreAgents.get(id)!;
        const state = this.state.agents.get(id)!;
        this.running.add(id);
        if (!this.paths.get(id)?.length) state.action = 'thinking';
        const streaming = provider === 'ollama' && 'stream' in adapter ? adapter : null;
        try {
            const request: CompletionRequest = {
                model: models.chat,
                temperature: 0.35,
                messages: [
                    {
                        role: 'system',
                        content: 'You are ' + agent.config.name + ', the ' + agent.config.role +
                            ' at Sheepjet Office. Reply directly to Denis in natural language. Only write the words you say. ' +
                            'Keep greetings brief. No planning notes, thought process, JSON or speaker prefix. ' +
                            'You can discuss and propose work. You cannot execute commands, browse or access repositories in chat. ' +
                            'Approved project notes: ' + this.context()
                    },
                    {
                        role: 'user',
                        content: JSON.stringify({
                            background: agent.memories.filter(m => m.type !== 'thought').slice(-3).map(m => m.content.slice(0, 350)),
                            earlierConversation: prior.map(line => ({ ...line, text: line.text.slice(0, 350) })),
                            messageFromDenis: text
                        })
                    }
                ]
            };
            let raw = '';
            if (streaming) {
                let lastSent = -Infinity;
                let previous = '';
                for await (const delta of streaming.stream(request)) {
                    raw += delta;
                    const now = Date.now();
                    if (now - lastSent < 100) continue;
                    const preview = publicReply(raw, true);
                    if (!preview || preview === previous) continue;
                    this.broadcast('chat-preview', { sender: state.name, text: preview });
                    previous = preview;
                    lastSent = now;
                }
            } else {
                raw = (await adapter.complete(request)).content;
            }
            const content = publicReply(raw);
            if (!content) throw Error('No public reply');
            this.speak(id, content);
        } catch {
            this.publish({ sender: 'System', text: state.name + ' couldn’t reply. Check the model and connection, then try again.' });
        } finally {
            if (streaming) this.broadcast('chat-preview', { sender: state.name, text: '' });
            this.running.delete(id);
            if (!this.paths.get(id)?.length) state.action = 'idle';
        }
    }

    private advanceOffice() {
        const now = Date.now();
        for (const [id, until] of this.speakingUntil) {
            if (until > now) continue;
            this.state.agents.get(id)!.thought = '';
            this.speakingUntil.delete(id);
        }
        for (const [id, path] of this.paths) {
            const agent = this.state.agents.get(id)!;
            advance(agent, path);
            if (!path.length) {
                this.paths.delete(id);
                agent.direction = 'down';
                agent.action = this.running.has(id) ? (agent.currentTask ? 'work' : 'thinking') : 'idle';
            } else agent.action = 'walk';
        }
    }

    private autoAssignAgent(): string {
        // Pick the agent with no current task, or the first one
        for (const [id, agent] of this.coreAgents) {
            if (!agent.currentTask) return id;
        }
        return 'alice'; // fallback
    }

    async update(_delta: number) {
        this.state.officeTime = new Date().toISOString();

        this.advanceOffice();
        this.takeBreak(Date.now());
        if (this.turns.length) {
            if (!this.running.size && !Array.from(this.thinkingLocks.values()).some(Boolean)) {
                void this.answer(this.turns.shift()!);
            }
            return;
        }

        // ─── AGENT THINK CYCLE ───
        this.coreAgents.forEach((coreAgent, id) => {
            if (provider==='ollama' && (this.running.size || Array.from(this.thinkingLocks.values()).some(Boolean))) return;
            if (!this.running.has(id) && !this.thinkingLocks.get(id) && this.steps.delete(id)) {
                coreAgent.config.inference.systemPrompt = 'Team discussion. Tools: create_task, hire_agent, write_note. For a status update, choose talk with target Denis and put the complete reply in message. '+this.context();
                this.thinkingLocks.set(id, true);

                const agentState = this.state.agents.get(id);
                if (!agentState) return;

                // Build nearby agents list
                const nearbyAgents: { name: string; role: string; distance: number }[] = [];
                this.coreAgents.forEach((other, otherId) => {
                    if (otherId === id) return;
                    const otherState = this.state.agents.get(otherId);
                    if (otherState) {
                        const dist = Math.abs(agentState.x - otherState.x) + Math.abs(agentState.y - otherState.y);
                        nearbyAgents.push({ name: other.config.name, role: other.config.role, distance: dist });
                    }
                });

                const recentMessages=coreAgent.getUnreadMessages().slice(-4);
                coreAgent.clearInbox();
                coreAgent.think({
                    time: this.state.officeTime,
                    location: `${agentState.x},${agentState.y}`,
                    nearbyAgents,
                    currentTask: coreAgent.currentTask || null,
                    recentMessages,
                    memories: [...coreAgent.memories.filter(m => m.type !== 'thought').slice(-2).map(m => m.content),
                        ...this.history.slice(-3).map(m => m.sender + ': ' + m.text.slice(0, 350))]
                }).then(async (decision) => {
                    // The legacy decision buffer includes internal planning. Never publish or persist it.
                    coreAgent.memories = coreAgent.memories.filter(m => m.type !== 'thought');
                    if (!this.paths.has(id)) agentState.action = agentState.currentTask ? 'work' : 'idle';

                    // ─── HANDLE TALK ACTION (Agent-to-Agent) ───
                    if (decision.action === 'talk' && decision.message) {
                        const targetName = decision.target || '';
                        let targetId = '';
                        this.coreAgents.forEach((a, aId) => {
                            if (a.config.name.toLowerCase() === targetName.toLowerCase()) targetId = aId;
                        });

                        const targetAgent = this.coreAgents.get(targetId);
                        if (targetAgent) {
                            const msg: ConversationMessage = {
                                from: coreAgent.config.name,
                                to: targetAgent.config.name,
                                content: decision.message,
                                timestamp: this.state.officeTime
                            };
                            targetAgent.receiveMessage(msg);

                            this.speak(id, '(to ' + targetAgent.config.name + ') ' + decision.message);
                            this.emitHighlight(
                                'conversation',
                                `${coreAgent.config.name} pinged ${targetAgent.config.name}`,
                                decision.message.slice(0, 120),
                                id
                            );
                            this.updateRelationship(id, targetId, 0.08);

                            // Save conversation memory
                            await this.memoryStore.saveMemory(id, {
                                content: `Said to ${targetAgent.config.name}: "${decision.message}"`,
                                type: 'conversation',
                                timestamp: this.state.officeTime,
                                importance: 0.7
                            }, this.sessionId);
                        } else if (['denis', 'dennis', 'user'].includes(targetName.toLowerCase()) || !targetName) {
                            this.speak(id, decision.message);
                        }
                    }

                    // ─── HANDLE TOOL EXECUTION ───
                    if (decision.action === 'use_tool' && decision.toolCall) {
                        // Special case: agent-created tasks
                        if (decision.toolCall.name === 'create_task') {
                            const { title, assignee } = decision.toolCall.params;
                            const targetId = assignee?.toLowerCase() || this.autoAssignAgent();
                            const targetAgent = this.coreAgents.get(targetId);
                            const targetState = this.state.agents.get(targetId);

                            if (targetAgent && targetState) {
                                targetAgent.currentTask = title;
                                targetState.currentTask = title;
                                await this.memoryStore.createTask(title, targetId);

                                this.broadcast('chat', {
                                    sender: coreAgent.config.name,
                                    text: `📋 Created task "${title}" for ${targetAgent.config.name}`
                                });
                                this.broadcast('task-update', {
                                    agentId: targetId,
                                    agentName: targetAgent.config.name,
                                    task: title,
                                    status: 'in_progress'
                                });
                                this.emitHighlight(
                                    'task',
                                    `${coreAgent.config.name} assigned work`,
                                    `"${title}" is now owned by ${targetAgent.config.name}.`,
                                    targetId
                                );
                            }
                        } else if(decision.toolCall.name==='hire_agent'){
                            this.speak(id,'You can add a teammate from Team.');
                        } else {
                            const result = await this.toolExecutor.execute(
                                decision.toolCall.name,
                                decision.toolCall.params
                            );

                            this.broadcast('chat', {
                                sender: coreAgent.config.name,
                                text: `🔧 Used tool [${decision.toolCall.name}]: ${result.success ? result.output.slice(0, 100) : result.error}`
                            });
                            this.emitHighlight(
                                'tool',
                                `${coreAgent.config.name} used ${decision.toolCall.name}`,
                                (result.success ? result.output : result.error || 'Tool failed').slice(0, 120),
                                id
                            );

                            coreAgent.addMemory({
                                content: `Tool ${decision.toolCall.name} result: ${result.output.slice(0, 200)}`,
                                type: 'task_result',
                                timestamp: this.state.officeTime,
                                importance: 0.8
                            });
                        }
                    }

                    // ─── PERSIST MEMORIES PERIODICALLY ───
                    if (coreAgent.memories.length) {
                        const recentMemories = coreAgent.memories.slice(-3);
                        await this.memoryStore.saveMemories(id, recentMemories, this.sessionId);
                    }

                }).catch(err => {
                    console.error(`Agent ${id} think error:`, err);
                }).finally(() => {
                    this.thinkingLocks.set(id, false);
                });
            }
        });

    }

    private clamp01(value: number): number {
        return Math.max(0, Math.min(1, value));
    }

    private emitHighlight(type: string, title: string, body: string, agentId?: string) {
        const payload: HighlightEvent = {
            type,
            title,
            body,
            agentId: agentId || null,
            scenario: this.currentScenario,
            time: this.state.officeTime
        };
        this.highlights = [payload, ...this.highlights].slice(0, 200);
        this.broadcast('highlight-event', payload);
    }

    private applyScenarioKickoff(scenarioName: string) {
        this.broadcast('scenario-event', {
            type: 'scenario-started',
            scenario: scenarioName,
            time: this.state.officeTime
        });

        this.broadcast('chat', {
            sender: '🎬 Producer',
            text: `Scenario loaded: ${scenarioName}. Let the office drama begin.`
        });

        this.emitHighlight(
            'scenario',
            `Scenario: ${scenarioName}`,
            `The office switched into ${scenarioName} mode.`,
        );

        this.state.agents.forEach((agent, id) => {
            agent.momentum = this.clamp01(agent.momentum + 0.15);
            agent.riskLevel = this.clamp01(agent.riskLevel + 0.1);
            if (Math.random() < 0.4) {
                this.emitHighlight(
                    'character_arc',
                    `${agent.name} steps up`,
                    `${agent.name} is pushing hard as ${scenarioName} starts.`,
                    id
                );
            }
        });
    }

    private applyChaosEvent(eventName: string) {
        const chaosMap: Record<string, { label: string; moodDelta: number; riskDelta: number; momentumDelta: number }> = {
            server_outage: { label: 'Server Outage', moodDelta: -0.25, riskDelta: 0.35, momentumDelta: 0.1 },
            funding_cut: { label: 'Funding Cut', moodDelta: -0.2, riskDelta: 0.28, momentumDelta: -0.05 },
            surprise_launch: { label: 'Surprise Launch', moodDelta: 0.12, riskDelta: 0.22, momentumDelta: 0.25 },
            client_escalation: { label: 'Client Escalation', moodDelta: -0.1, riskDelta: 0.3, momentumDelta: 0.08 },
            viral_tweet: { label: 'Viral Tweet', moodDelta: 0.25, riskDelta: 0.12, momentumDelta: 0.3 }
        };

        const selected = chaosMap[eventName] || chaosMap.server_outage;
        this.chaosHistory = [
            { event: eventName, label: selected.label, time: this.state.officeTime },
            ...this.chaosHistory
        ].slice(0, 100);
        this.broadcast('scenario-event', {
            type: 'chaos-triggered',
            event: eventName,
            label: selected.label,
            time: this.state.officeTime
        });

        this.broadcast('chat', {
            sender: '⚠️ Chaos Engine',
            text: `${selected.label} hit the office. Everyone reacts in real-time.`
        });

        this.emitHighlight(
            'chaos',
            selected.label,
            `Chaos event "${selected.label}" changed team mood and risk levels.`
        );

        this.state.agents.forEach((agent, id) => {
            agent.mood = this.clamp01(agent.mood + selected.moodDelta + (Math.random() - 0.5) * 0.08);
            agent.riskLevel = this.clamp01(agent.riskLevel + selected.riskDelta + Math.random() * 0.08);
            agent.momentum = this.clamp01(agent.momentum + selected.momentumDelta + (Math.random() - 0.5) * 0.05);
            if (agent.riskLevel > 0.75) {
                this.emitHighlight(
                    'high_risk',
                    `${agent.name} is under pressure`,
                    `${agent.name}'s risk level spiked after ${selected.label}.`,
                    id
                );
            }
        });

        // Chaos can create alliances or rivalries.
        const ids = Array.from(this.state.agents.keys());
        for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
                const delta = (Math.random() - 0.5) * 0.35;
                this.updateRelationship(ids[i], ids[j], delta);
            }
        }
    }

    private relationshipKey(a: string, b: string): string {
        return [a, b].sort().join('::');
    }

    private statusFromScore(score: number): RelationshipEdge['status'] {
        if (score > 0.35) return 'alliance';
        if (score < -0.35) return 'rivalry';
        return 'neutral';
    }

    private rebuildRelationshipGraph() {
        const ids = Array.from(this.state.agents.keys());
        for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
                const key = this.relationshipKey(ids[i], ids[j]);
                if (!this.relationships.has(key)) {
                    this.relationships.set(key, {
                        a: ids[i],
                        b: ids[j],
                        score: 0,
                        status: 'neutral',
                        updatedAt: this.state.officeTime
                    });
                }
            }
        }
        this.emitRelationshipGraph();
    }

    private updateRelationship(a: string, b: string, delta: number) {
        const key = this.relationshipKey(a, b);
        const existing = this.relationships.get(key) || {
            a: [a, b].sort()[0],
            b: [a, b].sort()[1],
            score: 0,
            status: 'neutral' as const,
            updatedAt: this.state.officeTime
        };
        const score = Math.max(-1, Math.min(1, existing.score + delta));
        const updated: RelationshipEdge = {
            ...existing,
            score,
            status: this.statusFromScore(score),
            updatedAt: this.state.officeTime
        };
        this.relationships.set(key, updated);
        this.emitRelationshipGraph();
    }

    private emitRelationshipGraph() {
        this.broadcast('relationship-update', this.buildRelationshipPayload());
    }

    private buildRelationshipPayload() {
        const idToName: Record<string, string> = {};
        this.state.agents.forEach((agent, id) => {
            idToName[id] = agent.name;
        });
        return {
            edges: Array.from(this.relationships.values()).map((edge) => ({
                ...edge,
                aName: idToName[edge.a] || edge.a,
                bName: idToName[edge.b] || edge.b
            })),
            time: this.state.officeTime
        };
    }

    public registerAudienceVote(eventName: string, voterId?: string) {
        const normalized = String(eventName || 'server_outage');
        this.audienceVotes[normalized] = (this.audienceVotes[normalized] || 0) + 1;
        const totalVotes = Object.values(this.audienceVotes).reduce((sum, value) => sum + value, 0);
        const shouldTrigger = this.audienceVotes[normalized] >= 3 || totalVotes % 5 === 0;

        if (shouldTrigger) {
            this.applyChaosEvent(normalized);
            this.emitHighlight(
                'audience_vote',
                `Audience triggered ${normalized}`,
                `Viewers forced a ${normalized} chaos event.`
            );
            this.audienceVotes[normalized] = 0;
        }

        return {
            accepted: true,
            event: normalized,
            voterId: voterId || null,
            tally: this.audienceVotes[normalized] || 0,
            triggered: shouldTrigger
        };
    }

    public getEpisodeRecap() {
        const topHighlights = [...this.highlights].slice(0, 10);
        const leaderboard = Array.from(this.state.agents.entries()).map(([id, agent]) => {
            const impact = (
                agent.momentum * 0.35 +
                agent.reputation * 0.3 +
                agent.mood * 0.2 +
                (1 - agent.riskLevel) * 0.15
            );
            return {
                id,
                name: agent.name,
                action: agent.action,
                mood: agent.mood,
                reputation: agent.reputation,
                riskLevel: agent.riskLevel,
                momentum: agent.momentum,
                impact: Number(impact.toFixed(3))
            };
        }).sort((a, b) => b.impact - a.impact);

        const avgMomentum = leaderboard.length
            ? leaderboard.reduce((sum, item) => sum + item.momentum, 0) / leaderboard.length
            : 0;
        const avgRisk = leaderboard.length
            ? leaderboard.reduce((sum, item) => sum + item.riskLevel, 0) / leaderboard.length
            : 0;
        const outcome = avgMomentum > 0.65 && avgRisk < 0.5
            ? 'Launch trajectory: team executed under pressure and came out stronger.'
            : avgRisk > 0.65
                ? 'High volatility: chaos dominated this episode.'
                : 'Mixed outcome: strong moments with unresolved tensions.';

        return {
            generatedAt: this.state.officeTime,
            scenario: this.currentScenario,
            topHighlights,
            leaderboard: leaderboard.slice(0, 10),
            outcomeCard: {
                title: `${this.currentScenario} Outcome`,
                summary: outcome,
                chaosEvents: this.chaosHistory.slice(0, 10),
                activeRelationships: Array.from(this.relationships.values()).filter((edge) => edge.status !== 'neutral').length
            }
        };
    }

    onJoin(client: Client, options: any) {
        console.log(client.sessionId, "joined the office room!");
        // Send existing tasks to newly joined client
        this.memoryStore.getTasks().then(tasks => {
            client.send('tasks-sync', tasks);
        });
        client.send('relationship-update', this.buildRelationshipPayload());
        client.send('layout-sync', { name: 'default', layout: this.currentLayout });
    }

    onLeave(client: Client, consented: boolean) {
        console.log(client.sessionId, "left the office room!");
    }

    async onDispose() {
        console.log("room", this.roomId, "disposing... saving memories");
        if(this.company)OfficeRoom.open.delete(this.company.id);
        // Persist all agent memories on shutdown
        for (const [id, agent] of this.coreAgents) {
            await this.memoryStore.saveMemories(id, agent.memories, this.sessionId);
        }
        await this.memoryStore.close();
    }
}
