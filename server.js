const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const PORT = process.env.PORT || 3000;
const ADMIN_NAME = (process.env.ADMIN_NAME || 'jose').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '67';

app.get('/health', (_req, res) => res.json({ ok: true, game: 'Futebol 2D' }));
app.get('/', (_req, res) => res.send(PAGE));

const rooms = new Map();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cleanName = (v, fallback) => String(v || fallback).replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 16) || fallback;
const makeRoomCode = () => Math.random().toString(36).slice(2, 6).toUpperCase();
function createRoom(code, hostId, name, withBot = false) {
  const room = { code, hostId, players: {}, ball: { x: 480, y: 270, vx: 0, vy: 0, radius: 11 }, score: [0,0], time: 180, started: false, lastGoal: 0, bot: false, turboUntil: 0, superKickUntil: 0, slowBallUntil: 0, freezeUntil: 0, giantBallUntil: 0, magnetUntil: 0, botSide: 1 };
  room.players[hostId] = { id: hostId, name, x: 170, y: 270, team: 0, color: '#42a5ff', score: 0, isBot: false };
  if (withBot) addBot(room);
  rooms.set(code, room);
  return room;
}
function addBot(room) {
  if (Object.values(room.players).some(p => p.isBot)) return;
  const id = 'bot-' + room.code;
  room.players[id] = { id, name: 'BOT ⚽', x: 790, y: 270, team: 1, color: '#ff6969', score: 0, isBot: true };
  room.bot = true;
}
function snapshot(room) {
  const now=Date.now(); return { code: room.code, players: Object.values(room.players).map(p => ({ id:p.id, name:p.name, x:p.x, y:p.y, team:p.team, color:p.color, isBot:p.isBot })), ball: room.ball, score: room.score, time: room.time, started: room.started, hostId: room.hostId, effects:{turbo:now<room.turboUntil,superKick:now<room.superKickUntil,slowBall:now<room.slowBallUntil,freeze:now<room.freezeUntil,giantBall:now<room.giantBallUntil,magnet:now<room.magnetUntil} };
}
function broadcast(room) { io.to(room.code).emit('state', snapshot(room)); }
function goal(room, team, reason='GOLAÇO!') {
  if (Date.now() - room.lastGoal < 1800) return;
  room.lastGoal = Date.now(); room.score[team]++; room.ball = { x:480, y:270, vx:0, vy:0 };
  Object.values(room.players).forEach(p => { p.x = p.team === 0 ? 170 : 790; p.y = 270; });
  io.to(room.code).emit('goal', { team, reason, score: room.score });
  broadcast(room);
}

io.on('connection', socket => {
  socket.on('createRoom', ({ name, bot }) => {
    const playerName = cleanName(name, 'Jogador');
    let code = makeRoomCode(); while (rooms.has(code)) code = makeRoomCode();
    const room = createRoom(code, socket.id, playerName, !!bot);
    socket.join(code); socket.data.room = code;
    socket.emit('joined', { ...snapshot(room), you: socket.id });
    broadcast(room); updateLobby();
  });
  socket.on('joinRoom', ({ code, name }) => {
    code = String(code || '').trim().toUpperCase(); const room = rooms.get(code);
    if (!room) return socket.emit('errorMsg', 'Sala não encontrada. Confira o código.');
    if (Object.values(room.players).filter(p => !p.isBot).length >= 2) return socket.emit('errorMsg', 'Essa sala já está cheia.');
    const team = Object.values(room.players).some(p => p.team === 1 && !p.isBot) ? 0 : 1;
    const player = { id: socket.id, name: cleanName(name, 'Jogador'), x: team === 0 ? 170 : 790, y: 270, team, color: team === 0 ? '#42a5ff' : '#ff6969', score: 0, isBot: false };
    room.players[socket.id] = player; socket.join(code); socket.data.room = code;
    socket.emit('joined', { ...snapshot(room), you: socket.id }); broadcast(room); updateLobby();
  });
  socket.on('move', input => {
    const room = rooms.get(socket.data.room); if (!room) return;
    const p = room.players[socket.id]; if (!p) return;
    const dx = clamp(Number(input?.x) || 0, -1, 1), dy = clamp(Number(input?.y) || 0, -1, 1);
    const speed = Date.now() < room.turboUntil ? 5.5 : 4.0;
    const mag=Math.hypot(dx,dy)||1;
    if(Date.now() >= room.freezeUntil) { p.x = clamp(p.x + (dx/mag) * speed, 30, 930); p.y = clamp(p.y + (dy/mag) * speed, 30, 510); }
    if (input?.kick) {
      const b = room.ball, d = Math.hypot(b.x-p.x, b.y-p.y);
      if (d < 52) { const a = Math.atan2(b.y-p.y, b.x-p.x); const power=Date.now()<room.superKickUntil?16:9.2; b.vx += Math.cos(a)*power; b.vy += Math.sin(a)*power; }
    }
  });
  socket.on('startMatch', () => { const r=rooms.get(socket.data.room); if(r && r.hostId===socket.id){r.started=true; broadcast(r);} });
  socket.on('adminLogin', ({ name, password }) => {
    const r=rooms.get(socket.data.room);
    if (!r || r.hostId !== socket.id || String(name).toLowerCase() !== ADMIN_NAME || String(password) !== ADMIN_PASSWORD) return socket.emit('adminResult', {ok:false, message:'Acesso negado.'});
    socket.data.isAdmin = true; socket.emit('adminResult', {ok:true, message:'Painel liberado!'});
  });
  socket.on('adminAction', ({ action }) => {
    const r=rooms.get(socket.data.room); if(!r || r.hostId!==socket.id || !socket.data.isAdmin) return;
    const now=Date.now();
    const say=(m)=>io.to(r.code).emit('notice',m);
    if(action==='goalBlue') goal(r,0,'GOL ESPECIAL AZUL!');
    else if(action==='goalRed') goal(r,1,'GOL ESPECIAL VERMELHO!');
    else if(action==='turbo') { r.turboUntil=now+15000; say('TURBO ATIVADO POR 15 SEGUNDOS!'); }
    else if(action==='superKick') { r.superKickUntil=now+20000; say('CHUTE POTENTE ATIVADO!'); }
    else if(action==='slowBall') { r.slowBallUntil=now+15000; say('BOLA EM CÂMERA LENTA!'); }
    else if(action==='giantBall') { r.giantBallUntil=now+20000; say('BOLA GIGANTE!'); }
    else if(action==='freeze') { r.freezeUntil=now+5000; say('JOGADORES CONGELADOS POR 5 SEGUNDOS!'); }
    else if(action==='magnet') { r.magnetUntil=now+15000; say('ÍMÃ DA BOLA ATIVADO!'); }
    else if(action==='bot') { addBot(r); say('UM BOT ENTROU EM CAMPO!'); }
    else if(action==='reset') { r.score=[0,0]; r.time=180; r.ball={x:480,y:270,vx:0,vy:0,radius:11}; say('PLACAR REINICIADO!'); }
    else if(action==='swap') { Object.values(r.players).forEach(p=>{p.team=1-p.team;p.color=p.team===0?'#42a5ff':'#ff6969';}); say('TIMES TROCADOS!'); }
    else if(action==='centerBall') { r.ball={x:480,y:270,vx:0,vy:0,radius:11}; say('BOLA DEVOLVIDA AO MEIO!'); }
    else if(action==='clearEffects') { r.turboUntil=r.superKickUntil=r.slowBallUntil=r.freezeUntil=r.giantBallUntil=r.magnetUntil=0; say('TODOS OS EFEITOS DESATIVADOS!'); }
    else if(action==='speedMatch') { r.ball.vx*=1.8; r.ball.vy*=1.8; say('RITMO DA PARTIDA AUMENTADO!'); }
    broadcast(r);
  });
  socket.on('disconnect', () => {
    const code=socket.data.room, r=rooms.get(code); if(!r) return;
    delete r.players[socket.id];
    if(!Object.values(r.players).some(p=>!p.isBot)) rooms.delete(code);
    else { if(r.hostId===socket.id) r.hostId=Object.keys(r.players)[0]; broadcast(r); }
    updateLobby();
  });
});
function updateLobby(){ const list=[...rooms.values()].map(r=>({code:r.code,count:Object.values(r.players).filter(p=>!p.isBot).length,started:r.started})); io.emit('rooms',list); }

setInterval(() => {
  for (const r of rooms.values()) {
    if (!r.started) continue;
    const b=r.ball; const slow=Date.now()<r.slowBallUntil?0.55:1; b.x+=b.vx*slow; b.y+=b.vy*slow; b.vx*=0.985; b.vy*=0.985; b.radius=Date.now()<r.giantBallUntil?22:11;
    if(b.y<18||b.y>522){b.vy*=-0.82;b.y=clamp(b.y,18,522);}
    if(b.x<18){ if(b.y>205&&b.y<335) goal(r,1); else {b.vx*=-0.82;b.x=18;} }
    if(b.x>942){ if(b.y>205&&b.y<335) goal(r,0); else {b.vx*=-0.82;b.x=942;} }
    const bot=Object.values(r.players).find(p=>p.isBot);
    if(bot && Date.now()>=r.freezeUntil){ const targetX=r.ball.x>500?Math.min(850,r.ball.x-22):790; const targetY=r.ball.y; bot.x+=clamp(targetX-bot.x,-2.8,2.8); bot.y+=clamp(targetY-bot.y,-2.8,2.8); if(Math.hypot(bot.x-b.x,bot.y-b.y)<42){const a=Math.atan2(270-b.y,480-b.x);b.vx+=Math.cos(a)*0.8;b.vy+=Math.sin(a)*0.8;} }
    if(Date.now()<r.magnetUntil){const nearest=Object.values(r.players).filter(p=>!p.isBot).sort((a,c)=>Math.hypot(a.x-b.x,a.y-b.y)-Math.hypot(c.x-b.x,c.y-b.y))[0];if(nearest&&Math.hypot(nearest.x-b.x,nearest.y-b.y)<170){const a=Math.atan2(nearest.y-b.y,nearest.x-b.x);b.vx+=Math.cos(a)*0.22;b.vy+=Math.sin(a)*0.22;}}
    if(Math.abs(b.vx)+Math.abs(b.vy)<0.15){ for(const p of Object.values(r.players)){if(Math.hypot(p.x-b.x,p.y-b.y)<30){const a=Math.atan2(b.y-p.y,b.x-p.x);b.vx+=Math.cos(a)*1.2;b.vy+=Math.sin(a)*1.2;}} }
    broadcast(r);
  }
}, 50);

const PAGE = String.raw`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>Futebol 2D — Arena</title><style>
:root{--bg:#07111e;--panel:#101f31;--line:#263b52;--text:#edf6ff;--muted:#91a8bf;--blue:#42a5ff;--red:#ff6969}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 50% 0,#17324a,#07111e 65%);color:var(--text);font-family:system-ui,Arial,sans-serif;min-height:100vh}.wrap{max-width:1100px;margin:auto;padding:18px}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}.brand{font-weight:900;font-size:clamp(20px,4vw,30px);letter-spacing:.5px}.brand span{color:#65d99b}.pill{background:#12283b;border:1px solid var(--line);padding:8px 12px;border-radius:99px;color:var(--muted);font-size:12px}.panel{background:linear-gradient(145deg,#12243a,#0c1929);border:1px solid var(--line);border-radius:18px;padding:18px;box-shadow:0 16px 40px #0004}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.field{width:100%;padding:13px;border-radius:11px;border:1px solid #304960;background:#071523;color:white;font-size:15px;margin:7px 0 12px;outline:none}.btn{border:0;border-radius:11px;padding:12px 15px;font-weight:800;background:#2c9a70;color:white;cursor:pointer}.btn.secondary{background:#20364d;color:#e9f5ff}.btn.red{background:#a83e4b}.btn:disabled{opacity:.5}.muted{color:var(--muted);font-size:13px}.hidden{display:none!important}h2{margin:0 0 8px;font-size:19px}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.roomitem{display:flex;justify-content:space-between;align-items:center;padding:10px;border-bottom:1px solid #263b52}.gamebox{margin-top:14px}.scorebar{display:flex;justify-content:center;align-items:center;gap:18px;font-size:24px;font-weight:900;margin:5px 0 12px}.blue{color:var(--blue)}.redtxt{color:var(--red)}canvas{width:100%;display:block;border-radius:14px;border:2px solid #315b48;background:#177447;touch-action:none}.controls{display:flex;justify-content:space-between;align-items:center;margin-top:14px;gap:12px;min-height:142px}.joystick{width:138px;height:138px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#314d65,#14283c 68%);border:2px solid #54728c;box-shadow:inset 0 5px 18px #0008,0 8px 20px #0005;position:relative;touch-action:none;flex:none;user-select:none}.stick{position:absolute;width:58px;height:58px;border-radius:50%;left:38px;top:38px;background:linear-gradient(145deg,#8ba9c1,#38536c);border:2px solid #b9d2e5;box-shadow:0 5px 12px #0008;pointer-events:none}.kick{padding:17px 22px;min-width:112px;background:linear-gradient(145deg,#31c58a,#14724f);box-shadow:0 6px 0 #0c5038;font-size:15px}.kick:active{transform:translateY(3px);box-shadow:0 3px 0 #0c5038}.admin-grid{display:grid;grid-template-columns:1fr 1fr;gap:5px;max-height:55vh;overflow:auto;margin-top:8px}.admin-grid .btn{font-size:11px;padding:10px 6px}.hud{display:flex;justify-content:center;gap:12px;color:#d8f4e4;font-size:12px;margin:4px 0 8px}.notice{min-height:22px;color:#ffd77c;text-align:center;font-weight:800}.admin-dot{position:fixed;right:5px;bottom:5px;width:13px;height:13px;border-radius:50%;background:#ffffff08;border:1px solid #ffffff0c;cursor:pointer}.adminbox{position:fixed;right:12px;bottom:26px;width:min(310px,calc(100vw - 24px));z-index:10}.adminbox .btn{margin:3px 0}.small{font-size:11px;color:#7890a7}@media(max-width:650px){.grid{grid-template-columns:1fr}.wrap{padding:10px}.panel{padding:12px}.top{align-items:flex-start}.controls{align-items:center;min-height:132px}.joystick{width:124px;height:124px}.stick{left:32px;top:32px;width:56px;height:56px}.kick{min-width:102px;padding:16px 12px}.adminbox{right:8px;bottom:24px}.scorebar{margin:3px 0 8px}}
</style></head><body><div class="wrap"><div class="top"><div class="brand">⚽ FUTEBOL <span>2D</span></div><div class="pill" id="connection">● conectando...</div></div>
<section id="lobby"><div class="grid"><div class="panel"><h2>Entrar em campo</h2><div class="muted">Escolha como seu jogador será chamado.</div><label class="muted">Nome do boneco</label><input id="playerName" class="field" maxlength="16" placeholder="Ex.: Nando10" value="Jogador"><button class="btn" id="create">Criar sala</button> <button class="btn secondary" id="solo">Jogar contra BOT</button><hr style="border:0;border-top:1px solid #263b52;margin:18px 0"><label class="muted">Código da sala</label><input id="roomCode" class="field" maxlength="4" placeholder="AB12" style="text-transform:uppercase"><button class="btn secondary" id="join">Entrar na sala</button></div><div class="panel"><h2>Salas disponíveis</h2><div class="muted">Salas abertas aparecem aqui.</div><div id="rooms"><div class="muted" style="padding:16px 0">Procurando salas...</div></div></div></div><div class="panel" style="margin-top:14px"><h2>Como jogar</h2><div class="muted">No celular, arraste o analógico para correr e toque em CHUTAR perto da bola. No computador, use WASD ou as setas. Faça gols no lado adversário. O criador da sala pode iniciar a partida.</div></div></section>
<section id="game" class="gamebox hidden"><div class="panel"><div class="row" style="justify-content:space-between"><div><b id="roomLabel">Sala ----</b><div class="muted" id="playersLabel">Aguardando jogadores...</div></div><div class="row"><button class="btn secondary" id="copyCode">Copiar código</button><button class="btn red" id="leave">Sair</button></div></div><div class="scorebar"><span class="blue" id="blueScore">0</span><span class="muted">—</span><span class="redtxt" id="redScore">0</span></div><canvas id="field" width="960" height="540"></canvas><div class="notice" id="notice"></div><div class="hud"><span>🕹️ ANALÓGICO</span><span>⚽ CHUTE</span><span>🏃 MOVIMENTO LIVRE</span></div><div class="controls"><div class="joystick" id="joystick"><div class="stick" id="stick"></div></div><button class="kick" id="kick">CHUTAR<br>⚽</button></div><div class="row" style="justify-content:center;margin-top:12px"><button class="btn" id="start">Iniciar partida</button></div><div class="small" style="text-align:center;margin-top:8px">Dica: no computador, use WASD ou as setas + espaço para chutar.</div></div></section></div>
<button class="admin-dot hidden" id="adminDot" aria-label=""></button><div class="panel adminbox hidden" id="adminBox"><div class="row" style="justify-content:space-between"><b>🔒 Central secreta</b><button class="btn secondary" id="closeAdmin">×</button></div><div id="adminLogin"><input id="adminUser" class="field" placeholder="Nome" autocomplete="off"><input id="adminPass" class="field" placeholder="Senha" type="password"><button class="btn" id="adminEnter">Desbloquear</button></div><div id="adminTools" class="hidden"><div class="muted">Central de efeitos da partida:</div><div class="admin-grid"><button class="btn" data-action="goalBlue">⚽ Gol AZUL</button><button class="btn red" data-action="goalRed">⚽ Gol VERMELHO</button><button class="btn secondary" data-action="turbo">🚀 Turbo 15s</button><button class="btn secondary" data-action="superKick">💥 Chute potente</button><button class="btn secondary" data-action="slowBall">🐌 Bola lenta</button><button class="btn secondary" data-action="giantBall">🪩 Bola gigante</button><button class="btn secondary" data-action="freeze">🧊 Congelar 5s</button><button class="btn secondary" data-action="magnet">🧲 Ímã da bola</button><button class="btn secondary" data-action="bot">🤖 Chamar BOT</button><button class="btn secondary" data-action="swap">🔄 Trocar times</button><button class="btn secondary" data-action="centerBall">🎯 Bola no meio</button><button class="btn secondary" data-action="speedMatch">⚡ Ritmo turbo</button><button class="btn secondary" data-action="clearEffects">🧹 Limpar efeitos</button><button class="btn secondary" data-action="reset">↺ Reiniciar placar</button></div></div><div class="small" id="adminMsg"></div></div>
<script src="/socket.io/socket.io.js"></script><script>
const socket=io();let myId=null,state=null,roomCode=null,admin=false,keys={x:0,y:0},kickNow=false,moveTimer=null;const $=id=>document.getElementById(id);const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
socket.on('connect',()=>$('connection').textContent='● online');socket.on('disconnect',()=>$('connection').textContent='● reconectando...');socket.on('rooms',list=>{$('rooms').innerHTML=list.length?list.map(r=>'<div class="roomitem"><span><b>'+r.code+'</b><div class="small">'+r.count+'/2 jogadores '+(r.started?'· em jogo':'')+'</div></span><button class="btn secondary" data-room="'+r.code+'">Entrar</button></div>').join(''):'<div class="muted" style="padding:16px 0">Nenhuma sala aberta. Crie uma!</div>';document.querySelectorAll('[data-room]').forEach(b=>b.onclick=()=>join(b.dataset.room));});
socket.on('joined',s=>{state=s;myId=s.you;roomCode=s.code;$('lobby').classList.add('hidden');$('game').classList.remove('hidden');$('adminDot').classList.remove('hidden');$('roomLabel').textContent='Sala '+s.code; $('adminTools').classList.add('hidden');$('adminLogin').classList.remove('hidden');admin=false;draw();});socket.on('state',s=>{state=s;draw();});socket.on('errorMsg',m=>alert(m));socket.on('goal',g=>{$('notice').textContent=g.reason+'  Placar atualizado!';setTimeout(()=>$('notice').textContent='',2200);});socket.on('notice',m=>{$('notice').textContent=m;setTimeout(()=>$('notice').textContent='',2500);});socket.on('adminResult',r=>{$('adminMsg').textContent=r.message;if(r.ok){admin=true;$('adminLogin').classList.add('hidden');$('adminTools').classList.remove('hidden');}});
function name(){return $('playerName').value.trim()||'Jogador'}function join(code){socket.emit('joinRoom',{code,name:name()});} $('create').onclick=()=>socket.emit('createRoom',{name:name(),bot:false});$('solo').onclick=()=>socket.emit('createRoom',{name:name(),bot:true});$('join').onclick=()=>join($('roomCode').value);$('start').onclick=()=>socket.emit('startMatch');$('leave').onclick=()=>location.reload();$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText(roomCode);$('notice').textContent='Código copiado!';}catch(e){$('notice').textContent='Código da sala: '+roomCode;}};
function sendMove(){if(roomCode)socket.emit('move',{x:keys.x,y:keys.y,kick:kickNow});kickNow=false;}const joy=$('joystick'),stick=$('stick');let joyPointer=null;function joyMove(e){const r=joy.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,max=42,dist=Math.hypot(dx,dy),scale=dist>max?max/dist:1;const sx=dx*scale,sy=dy*scale;stick.style.transform='translate('+sx+'px,'+sy+'px)';keys={x:Math.max(-1,Math.min(1,sx/max)),y:Math.max(-1,Math.min(1,sy/max))};sendMove();}joy.addEventListener('pointerdown',e=>{e.preventDefault();joyPointer=e.pointerId;joy.setPointerCapture(joyPointer);joyMove(e);});joy.addEventListener('pointermove',e=>{if(e.pointerId===joyPointer)joyMove(e);});function joyEnd(e){if(e.pointerId!==joyPointer)return;joyPointer=null;keys={x:0,y:0};stick.style.transform='translate(0,0)';sendMove();}joy.addEventListener('pointerup',joyEnd);joy.addEventListener('pointercancel',joyEnd);$('kick').onpointerdown=e=>{e.preventDefault();kickNow=true;sendMove();};document.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' ','w','a','s','d'].includes(e.key)){e.preventDefault();let x=0,y=0;if(e.key==='ArrowUp'||e.key==='w')y=-1;if(e.key==='ArrowDown'||e.key==='s')y=1;if(e.key==='ArrowLeft'||e.key==='a')x=-1;if(e.key==='ArrowRight'||e.key==='d')x=1;if(e.key===' ')kickNow=true;keys={x,y};sendMove();}});document.addEventListener('keyup',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(e.key)){keys={x:0,y:0};sendMove();}});moveTimer=setInterval(()=>{if(keys.x||keys.y)sendMove();},65);
const canvas=$('field'),ctx=canvas.getContext('2d');let frame=0;function draw(){if(!state)return;frame++;$('blueScore').textContent=state.score[0];$('redScore').textContent=state.score[1];$('playersLabel').textContent=state.players.map(p=>p.name+(p.id===myId?' (você)':'')).join('  ·  ');$('start').classList.toggle('hidden',state.hostId!==myId||state.started);ctx.clearRect(0,0,960,540);
// gramado com faixas, textura e linhas
for(let i=0;i<12;i++){ctx.fillStyle=i%2?'#187448':'#1b8050';ctx.fillRect(i*80,0,80,540);}for(let i=0;i<180;i++){const x=(i*137)%960,y=(i*79)%540;ctx.fillStyle='rgba(220,255,225,.045)';ctx.fillRect(x,y,2,2);}ctx.strokeStyle='rgba(238,255,242,.88)';ctx.lineWidth=3;ctx.strokeRect(18,18,924,504);ctx.beginPath();ctx.moveTo(480,18);ctx.lineTo(480,522);ctx.stroke();ctx.beginPath();ctx.arc(480,270,78,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(480,270,4,0,Math.PI*2);ctx.fillStyle='#eaffef';ctx.fill();
// áreas e gols com profundidade
ctx.strokeRect(18,165,125,210);ctx.strokeRect(18,215,48,110);ctx.strokeRect(817,165,125,210);ctx.strokeRect(894,215,48,110);ctx.fillStyle='#d8e8e0';ctx.fillRect(0,214,18,112);ctx.fillRect(942,214,18,112);ctx.strokeStyle='#b9d9c7';ctx.lineWidth=2;for(let y=218;y<326;y+=12){ctx.beginPath();ctx.moveTo(2,y);ctx.lineTo(16,y);ctx.moveTo(944,y);ctx.lineTo(958,y);ctx.stroke();}
// jogadores em estilo sprite com sombra, pernas, camisa e nome
for(const p of state.players){const moving=(p.id===myId&&(keys.x||keys.y));const bob=moving?Math.sin(frame*.45)*2:0;ctx.save();ctx.translate(p.x,p.y+bob);ctx.fillStyle='#062b1d66';ctx.beginPath();ctx.ellipse(2,17,18,8,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#142b38';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-6,9);ctx.lineTo(-8+(moving?Math.sin(frame*.45)*4:0),19);ctx.moveTo(6,9);ctx.lineTo(8-(moving?Math.sin(frame*.45)*4:0),19);ctx.stroke();ctx.fillStyle=p.team===0?'#1877d2':'#d83d4c';ctx.beginPath();ctx.roundRect(-13,-10,26,22,7);ctx.fill();ctx.fillStyle=p.team===0?'#9bd5ff':'#ffd1d1';ctx.fillRect(-2,-8,4,17);ctx.fillStyle='#f0c7a4';ctx.beginPath();ctx.arc(0,-17,9,0,Math.PI*2);ctx.fill();ctx.fillStyle='#283748';ctx.beginPath();ctx.arc(0,-20,9,Math.PI,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.font='bold 9px system-ui';ctx.textAlign='center';ctx.fillText(p.isBot?'BOT':(p.team===0?'10':'9'),0,3);if(p.id===myId){ctx.strokeStyle='#ffe082';ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(0,0,24,0,Math.PI*2);ctx.stroke();}ctx.fillStyle='#fff';ctx.font='bold 13px system-ui';ctx.shadowColor='#062015';ctx.shadowBlur=5;ctx.fillText(p.name.slice(0,13),0,-32);ctx.restore();}
// bola com sombra, painel e brilho
const br=state.ball.radius||11;ctx.fillStyle='#05241866';ctx.beginPath();ctx.ellipse(state.ball.x+3,state.ball.y+br*.9,br*1.1,br*.55,0,0,Math.PI*2);ctx.fill();const grad=ctx.createRadialGradient(state.ball.x-br*.35,state.ball.y-br*.4,2,state.ball.x,state.ball.y,br*1.4);grad.addColorStop(0,'#fff');grad.addColorStop(1,'#c9d5d8');ctx.fillStyle=grad;ctx.beginPath();ctx.arc(state.ball.x,state.ball.y,br,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#273746';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#263746';ctx.beginPath();ctx.arc(state.ball.x,state.ball.y,br*.32,0,Math.PI*2);ctx.fill();if(!state.started){ctx.fillStyle='#001b';ctx.fillRect(0,0,960,540);ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='900 30px system-ui';ctx.fillText('AGUARDANDO INÍCIO',480,260);ctx.font='16px system-ui';ctx.fillText('O criador da sala deve iniciar a partida',480,292);}}
$('adminDot').onclick=()=>$('adminBox').classList.toggle('hidden');$('closeAdmin').onclick=()=>$('adminBox').classList.add('hidden');$('adminEnter').onclick=()=>socket.emit('adminLogin',{name:$('adminUser').value,password:$('adminPass').value});document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>socket.emit('adminAction',{action:b.dataset.action}));
</script></body></html>`;

server.listen(PORT, () => console.log(`Futebol 2D rodando na porta ${PORT}`));
