'use strict';
const express=require('express');
const http=require('http');
const {Server}=require('socket.io');
const Database=require('better-sqlite3');
const path=require('path');
const {ROLES,ROLE_ORDER,generateScenario,buildPhases,getEventForPhase,calcResult,validateInvoice,validateContract}=require('./scenarios');

const app=express();
const server=http.createServer(app);
const io=new Server(server,{cors:{origin:'*'}});
app.use(express.json());

// ── DB ──────────────────────────────────────────────────────────────────────
const db=new Database(path.join(__dirname,'ved.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS results(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id TEXT,player_name TEXT,role TEXT,
    total_profit REAL,margin REAL,grade TEXT,delay INTEGER,rep INTEGER,
    scenario_title TEXT,created_at INTEGER DEFAULT(strftime('%s','now'))
  );
`);

// ── ROOMS (in-memory) ────────────────────────────────────────────────────────
// Map<roomId, Room>
// Room: {id,scenario,phases,players:Map<sid,Player>,chat[],phaseIdx,jointVotes:{},triggeredEvts[],status,hostSid}
const rooms=new Map();

function makeRoom(id){
  const sc=generateScenario();
  const phases=buildPhases(sc);
  return{id,scenario:sc,phases,players:new Map(),chat:[],phaseIdx:0,jointVotes:{},triggeredEvts:[],status:'waiting',hostSid:null};
}
function roomPlayers(room){
  return Array.from(room.players.values()).map(p=>({
    name:p.name,role:p.role,roleName:ROLES[p.role]?.name||p.role,
    emoji:ROLES[p.role]?.emoji||'?',ready:p.ready,
  }));
}
function saveResults(room){
  const r=calcResult(room.scenario);
  room.players.forEach(p=>{
    db.prepare(`INSERT INTO results(room_id,player_name,role,total_profit,margin,grade,delay,rep,scenario_title)VALUES(?,?,?,?,?,?,?,?,?)`)
      .run(room.id,p.name,p.role,r.totalProfit,r.margin,r.grade,r.delay,r.rep,room.scenario.title);
  });
}

// ── SOCKET.IO ────────────────────────────────────────────────────────────────
io.on('connection',sock=>{

  sock.on('room:join',({roomId,playerName})=>{
    const id=(roomId||'').toUpperCase().trim();
    if(!rooms.has(id)){sock.emit('s:err',{msg:'Комната не найдена'});return;}
    const room=rooms.get(id);
    if(room.status==='playing'){sock.emit('s:err',{msg:'Игра уже идёт'});return;}
    if(room.players.size>=4){sock.emit('s:err',{msg:'Комната заполнена (макс. 4)'});return;}

    const taken=new Set([...room.players.values()].map(p=>p.role));
    const role=ROLE_ORDER.find(r=>!taken.has(r))||ROLE_ORDER[0];
    if(!room.hostSid)room.hostSid=sock.id;

    sock.join(id);
    sock.data={roomId:id,name:playerName,role};
    room.players.set(sock.id,{socketId:sock.id,name:playerName,role,ready:false});

    sock.emit('s:joined',{roomId:id,role,roleInfo:ROLES[role],roles:ROLES,scenario:room.scenario,phases:room.phases,players:roomPlayers(room)});
    io.to(id).emit('s:players',{players:roomPlayers(room)});
    sysMsg(room,id,`${playerName} (${ROLES[role]?.name}) вошёл в комнату`);
  });

  sock.on('room:ready',()=>{
    const{roomId:id,name,role}=sock.data||{};
    if(!id||!rooms.has(id))return;
    const room=rooms.get(id);
    const p=room.players.get(sock.id);
    if(!p)return;
    p.ready=true;
    io.to(id).emit('s:players',{players:roomPlayers(room)});
    const all=[...room.players.values()];
    if(all.length>=2&&all.every(p=>p.ready)){
      room.status='briefing';
      io.to(id).emit('s:briefing',{scenario:room.scenario,phases:room.phases,roles:ROLES,players:roomPlayers(room)});
    }
  });

  sock.on('game:start',()=>{
    const{roomId:id}=sock.data||{};
    if(!id||!rooms.has(id))return;
    const room=rooms.get(id);
    if(room.status!=='briefing')return;
    room.status='playing';
    io.to(id).emit('s:phase',makePhasePayload(room));
  });

  sock.on('game:decide',({optionId})=>{
    const{roomId:id,name,role}=sock.data||{};
    if(!id||!rooms.has(id))return;
    const room=rooms.get(id);
    if(room.status!=='playing')return;
    const phase=room.phases[room.phaseIdx];
    if(!phase)return;

    const isLead=phase.role===role;
    const isJoint=phase.joint&&phase.jointWith===role;
    if(!isLead&&!isJoint){sock.emit('s:err',{msg:`Сейчас этап ${ROLES[phase.role]?.name}. Ждите своей очереди.`});return;}

    const opt=phase.opts.find(o=>o.id===optionId);
    if(!opt)return;

    if(phase.joint){
      if(!room.jointVotes[phase.id])room.jointVotes[phase.id]={};
      room.jointVotes[phase.id][role]={optId:optionId,label:opt.lbl,name};
      io.to(id).emit('s:joint-vote',{phaseId:phase.id,voterRole:role,voterName:name,optId:optionId,optLabel:opt.lbl});

      // Check if both required roles have voted
      const needed=[phase.role,phase.jointWith];
      const votes=room.jointVotes[phase.id];
      if(needed.every(r=>votes[r])){
        // Lead role's choice wins
        const leadOpt=phase.opts.find(o=>o.id===votes[phase.role].optId)||opt;
        applyDecision(room,id,phase,leadOpt);
      } else {
        const waiting=needed.filter(r=>!votes[r]).map(r=>ROLES[r]?.name);
        sysMsg(room,id,`Ожидаем голос: ${waiting.join(', ')}`);
      }
    } else {
      if(!isLead)return;
      applyDecision(room,id,phase,opt);
    }
  });

  // Doc validation via socket (for multiplayer doc step)
  sock.on('game:doc',({type,data})=>{
    const{roomId:id,role}=sock.data||{};
    if(!id||!rooms.has(id))return;
    const errs=type==='invoice'?validateInvoice(data):validateContract(data);
    if(errs.length){sock.emit('s:doc-result',{valid:false,errors:errs});return;}
    const room=rooms.get(id);
    if(!room.scenario.documents)room.scenario.documents={};
    room.scenario.documents[type]=data;
    if(room.scenario.documents.invoice&&room.scenario.documents.contract)room.scenario.docsOk=true;
    sock.emit('s:doc-result',{valid:true,errors:[],docsOk:!!room.scenario.docsOk});
    io.to(id).emit('s:doc-saved',{type,savedBy:sock.data.name,docsOk:!!room.scenario.docsOk});
  });

  sock.on('game:doc-step',()=>{
    const{roomId:id}=sock.data||{};
    if(!id||!rooms.has(id))return;
    const room=rooms.get(id);
    const phase=room.phases[room.phaseIdx];
    if(!phase?.isDocStep)return;
    const ok=!!room.scenario.docsOk;
    const fakeOpt={id:ok?'verified':'unverified',lbl:ok?'Документы проверены':'Без проверки',
      eff:{profit:ok?0:-2500,delay:0,rep:ok?5:-15},
      expl:ok?'Документы проверены. Таможня пропустила без задержек. +5 к репутации.':'Документы не проверены. Штраф −2,500 и −15 к репутации.'};
    applyDecision(room,id,phase,fakeOpt);
  });

  sock.on('chat:send',({text})=>{
    const{roomId:id,name,role}=sock.data||{};
    if(!id)return;
    const msg={from:name,role,roleName:ROLES[role]?.name,text:String(text).slice(0,400),ts:Date.now()};
    rooms.get(id)?.chat.push(msg);
    io.to(id).emit('s:chat',msg);
  });

  sock.on('disconnect',()=>{
    const{roomId:id,name,role}=sock.data||{};
    if(!id||!rooms.has(id))return;
    const room=rooms.get(id);
    room.players.delete(sock.id);
    sysMsg(room,id,`${name} (${ROLES[role]?.name}) покинул комнату`);
    if(room.players.size===0){rooms.delete(id);return;}
    io.to(id).emit('s:players',{players:roomPlayers(room)});
  });
});

function applyDecision(room,roomId,phase,opt){
  const sc=room.scenario;
  sc.profit=(sc.profit||0)+(opt.eff.profit||0);
  sc.delay=Math.max(0,(sc.delay||0)+(opt.eff.delay||0));
  sc.rep=Math.max(0,Math.min(100,(sc.rep||100)+(opt.eff.rep||0)));
  sc.decisions=[...(sc.decisions||[]),{phaseId:phase.id,phaseTitle:phase.title,block:phase.block,blockName:phase.blockName,role:phase.role,optId:opt.id,label:opt.lbl,expl:opt.expl,eff:opt.eff,ts:Date.now()}];
  room.phaseIdx+=1;

  // Random event
  const ev=getEventForPhase(phase.block||1,room.triggeredEvts);
  if(ev){sc.profit+=ev.eff.profit||0;sc.delay=Math.max(0,sc.delay+(ev.eff.delay||0));sc.rep=Math.max(0,Math.min(100,sc.rep+(ev.eff.rep||0)));sc.events=[...(sc.events||[]),ev];room.triggeredEvts.push(ev.id);}

  io.to(roomId).emit('s:phase-result',{phaseId:phase.id,phaseTitle:phase.title,optId:opt.id,optLabel:opt.lbl,expl:opt.expl,eff:opt.eff,randomEvent:ev||null,scenario:sc});

  const isLast=room.phaseIdx>=room.phases.length;
  if(isLast){
    room.status='done';sc.completed=true;
    const result=calcResult(sc);sc.result=result;
    saveResults(room);
    io.to(roomId).emit('s:done',{scenario:sc,result,decisions:sc.decisions});
  } else {
    setTimeout(()=>io.to(roomId).emit('s:phase',makePhasePayload(room)),150);
  }
}

function makePhasePayload(room){
  const phase=room.phases[room.phaseIdx];
  return{phase,phaseIdx:room.phaseIdx,total:room.phases.length,scenario:room.scenario};
}
function sysMsg(room,id,text){const msg={from:'Система',text,sys:true,ts:Date.now()};room.chat.push(msg);io.to(id).emit('s:chat',msg);}

// ── REST ─────────────────────────────────────────────────────────────────────
app.get('/api/rooms',(_,res)=>{
  const list=[];
  rooms.forEach((room,id)=>{
    if(room.status!=='done')list.push({id,icon:room.scenario.icon,title:room.scenario.title,playerCount:room.players.size,status:room.status,players:roomPlayers(room)});
  });
  res.json(list);
});
app.post('/api/rooms',(req,res)=>{
  const{hostName}=req.body;
  if(!hostName||hostName.trim().length<2)return res.status(400).json({error:'Введите имя'});
  const id=Math.random().toString(36).slice(2,8).toUpperCase();
  rooms.set(id,makeRoom(id));
  res.json({id,scenario:rooms.get(id).scenario});
});
app.get('/api/leaderboard',(_,res)=>{
  res.json(db.prepare(`SELECT player_name,role,total_profit,grade,rep,delay,scenario_title,created_at FROM results ORDER BY total_profit DESC LIMIT 30`).all());
});
app.get('/',(_,res)=>res.sendFile(path.join(__dirname,'index.html')));

const PORT=process.env.PORT||3000;
server.listen(PORT,()=>console.log(`✅ ВЭД-Квест v3 → http://localhost:${PORT}`));
