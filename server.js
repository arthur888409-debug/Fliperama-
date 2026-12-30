// Servidor do Briga em JG: entrega o jogo, cuida das salas e calcula a luta.
const fs = require('fs'), path = require('path'), http = require('http'), vm = require('vm'), crypto = require('crypto');
const { Server } = require('socket.io');
const THREE = require('three');

const PORTA = process.env.PORT || 3000;
const ESPERA = Number(process.env.ESPERA_MS || 30000); // prazo para quem caiu voltar
const PAGINA = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const JOGO = new vm.Script(PAGINA.match(/<script id="jogo">([\s\S]*?)<\/script>/)[1]);

/* ---------- o mesmo código do jogo, rodando sem tela ---------- */
function elemento() {
  const e = { style: {}, children: [], firstChild: null, textContent: '', innerHTML: '', width: 0, height: 0,
    classList: { toggle() {}, add() {}, remove() {} } };
  for (const n of ['append', 'prepend', 'appendChild', 'remove', 'setAttribute', 'addEventListener', 'setPointerCapture']) e[n] = () => {};
  e.getContext = () => new Proxy({}, { get: (o, p) => p in o ? o[p] : (...a) =>
    p === 'getImageData' || p === 'createImageData'
      ? { data: new Uint8ClampedArray(4 * (a.length > 2 ? a[2] * a[3] : a[0] * a[1])) }
      : { addColorStop() {} }, set: (o, p, v) => (o[p] = v, true) });
  return e;
}
function criaMotor() {
  const achados = {}, timers = new Set();
  class SemTela { constructor() { this.domElement = elemento(); this.shadowMap = {}; this.info = {}; }
    setPixelRatio() {} setSize() {} render() {} }
  const ctx = {
    THREE: { ...THREE, WebGLRenderer: SemTela }, console, performance,
    document: { querySelector: q => achados[q] || (achados[q] = elemento()), querySelectorAll: () => [],
      getElementById: () => null, createElement: () => elemento(), body: elemento(), documentElement: elemento(), addEventListener() {} },
    navigator: {}, devicePixelRatio: 1, innerWidth: 800, innerHeight: 400,
    addEventListener() {}, requestAnimationFrame() {}, matchMedia: () => ({ matches: false }),
    setTimeout: (f, ms) => { const t = setTimeout(() => { timers.delete(t); f(); }, ms); timers.add(t); return t; },
    clearTimeout: t => { clearTimeout(t); timers.delete(t); },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  JOGO.runInContext(ctx);
  vm.runInContext(`
    let EV=[],seq=0,relogio=0;
    animate=animaBase;
    sfx=n=>EV.push(['f',n]);
    say=(k,ev,txt,fila)=>EV.push(['s',k,ev,txt,fila]);
    burst=(x,y,z,c,n)=>EV.push(['b',x,y,z,c,n]);
    impacto=(x,y,z,f)=>EV.push(['i',x,y,z,f]);
    const num=v=>Math.round(v*1000)/1000||0;
    this.API={
      inicia(chars,m){map=m;pick=chars[0];reset(m);after='fight';tl=120;
        chars.forEach((k,i)=>fighter(k,i?1.6:-1.6,0));F[0].foe=F[1];F[1].foe=F[0];mode='intro';relogio=0;EV=[];$('#msg').textContent='';$('#cb').textContent=''},
      passo(dt){time+=dt;clock+=dt;
        if(mode=='intro'){relogio+=dt;if(relogio>7)go();else F.forEach((f,i)=>animate(f,G,dt,i?-1:1))}
        else simula(dt);
        for(const p of fx)scene.remove(p.p);fx=[];shake=0},
      tecla(i,a,on){if(mode=='fight')tecla(F[i],a,on)},
      mira(i,a){if(F[i])F[i].cy=a},
      especial(i,n){const f=F[i];if(mode=='fight'&&KIT[f.k][n]&&['idle','walk','crouch','block'].includes(f.st))gemasSp(f,n)},
      solta(){F.forEach(f=>f.keys={})},
      acabou(){return mode=='over'&&F.some(f=>f.wins>=2)},
      estado(){const s={m:mode,msg:$('#msg').textContent,cb:$('#cb').textContent,tl:Math.max(0,Math.ceil(tl)),ev:EV,
        S:shots.map(q=>(q.id||(q.id=++seq),[q.id,F.indexOf(q.f),q.type,q.el||0,num(q.g.position.x),num(q.g.position.y),num(q.g.position.z),num(q.g.rotation.z)])),
        F:F.map((f,i)=>({ux:f.ux,uz:f.uz,lk:f.lock!==false,x:num(f.x),y:num(f.y||0),z:num(f.z),hp:num(f.hp),en:num(f.en),st:f.st,a:f.a,done:f.done,fo:num(f.follow||0),su:num(f.sujo||0),kid:f.kid,w:f.wins,t:num(f.t),
          dk:num(f.dk||0),di:num(f.disco||0),bf:num(f.buff||0),ac:num(f.acid||0),d:F[1-i].x>f.x?1:-1,p:f.pose.map(num),
          th:f.thor?[f.thor.st,num(f.thor.x),num(f.thor.t)]:null,
          dg:f.dogs?f.dogs.map(q=>[num(q.g.position.x),num(q.g.position.y),num(q.g.position.z),num(q.g.rotation.y),num(q.n.rotation.x)]):null,
          zn:f.zone?[num(f.zone.x),num(f.zone.z),f.zone.on,num(f.zone.t)]:null}))};
        EV=[];return s},
      personagens:Object.keys(C),mapas:MAPS.length
    };`, ctx);
  return { ...ctx.API, fim() { timers.forEach(clearTimeout); timers.clear(); } };
}
const referencia = criaMotor();
const PERSONAGENS = [...referencia.personagens], MAPAS = referencia.mapas;
referencia.fim();

/* ---------- salas ---------- */
const salas = new Map();
const limpo = (t, n) => String(t ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const chave = (senha, sal) => crypto.scryptSync(senha, sal, 32);
const codigoNovo = () => { let c; do c = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[crypto.randomInt(31)]).join(''); while (salas.has(c)); return c; };

const servidor = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/' || u === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }); return res.end(PAGINA); }
  if (u === '/saude') return res.end('ok');
  res.writeHead(404); res.end();
});
const io = new Server(servidor, { maxHttpBufferSize: 4096 });

const lutadores = s => s.luta ? s.luta.ids : s.jogadores.slice(0, 2).map(j => j.id);
function publico(s) {
  return { codigo: s.codigo, nome: s.nome, mapa: s.mapa, repetir: s.repetir, anfitriao: s.anfitriao, fase: s.fase, aguardando: s.aguardando,
    jogadores: s.jogadores.map(j => ({ id: j.id, nome: j.nome, char: j.char, pronto: j.pronto, online: j.online })),
    ids: lutadores(s), chars: s.luta ? s.luta.chars : [], nomes: s.luta ? s.luta.nomes : [] };
}
const avisa = s => io.to(s.codigo).emit('sala', publico(s));

function paraLuta(s) { if (s.luta) { clearInterval(s.luta.relogio); s.luta.motor.fim(); s.luta = null; } }
function paraSala(s) {
  const perdedor = s.perdedor; s.perdedor = null;
  paraLuta(s); s.fase = 'lobby'; s.aguardando = null;
  s.jogadores.forEach(j => { j.pronto = false; });
  // quem perdeu cede a vaga para o próximo da fila
  if (perdedor && s.jogadores.length > 2) { const i = s.jogadores.findIndex(j => j.id === perdedor); if (i >= 0) s.jogadores.push(...s.jogadores.splice(i, 1)); }
  avisa(s);
}
function comeca(s, ids, chars) {
  paraLuta(s);
  const motor = criaMotor();
  motor.inicia(chars, s.mapa);
  const luta = s.luta = { motor, ids, chars, nomes: ids.map(id => s.jogadores.find(j => j.id === id).nome), n: 0, antes: process.hrtime.bigint(), sobra: 0 };
  s.fase = 'jogo'; s.aguardando = null; s.perdedor = null;
  avisa(s);
  luta.relogio = setInterval(() => {
    const agora = process.hrtime.bigint();
    luta.sobra = Math.min(.25, luta.sobra + Number(agora - luta.antes) / 1e9); luta.antes = agora;
    if (s.aguardando) { luta.sobra = 0; return; } // luta parada enquanto alguém reconecta
    try {
      while (luta.sobra >= 1 / 60) { motor.passo(1 / 60); luta.sobra -= 1 / 60; luta.n++; }
      const e = motor.estado();
      io.to(s.codigo).emit('s', e);
      if (s.fase === 'jogo' && motor.acabou()) {
        s.fase = 'fim';
        const i = e.F[0].w >= 2 ? 1 : 0; s.perdedor = ids[i];
        avisa(s);
      }
    } catch (erro) { console.error('erro na luta', s.codigo, erro); io.to(s.codigo).emit('aviso', 'A luta deu erro e voltou para a sala.'); paraSala(s); }
  }, 33);
}
function remove(s, id, motivo) {
  const i = s.jogadores.findIndex(j => j.id === id); if (i < 0) return;
  const [j] = s.jogadores.splice(i, 1);
  clearTimeout(j.prazo);
  if (!s.jogadores.length) { paraLuta(s); salas.delete(s.codigo); return; }
  if (s.anfitriao === id) s.anfitriao = (s.jogadores.find(q => q.online) || s.jogadores[0]).id;
  io.to(s.codigo).emit('aviso', j.nome + ' ' + motivo);
  if (s.luta && s.luta.ids.includes(id)) return paraSala(s);
  avisa(s);
}

io.on('connection', sock => {
  let sala = null, eu = null, erros = 0;
  const responde = (cb, r) => typeof cb === 'function' && cb(r);
  const jogador = () => sala && sala.jogadores.find(j => j.id === eu);
  const anfitriao = () => sala && sala.anfitriao === eu;
  const vaga = () => sala && sala.luta ? sala.luta.ids.indexOf(eu) : -1;
  function liga(s, j) {
    sala = s; eu = j.id;
    if (j.sock && j.sock !== sock.id) io.sockets.sockets.get(j.sock)?.disconnect(true);
    j.sock = sock.id; j.online = true; clearTimeout(j.prazo); sock.join(s.codigo);
    if (s.aguardando === j.id) s.aguardando = null;
    const outro = s.luta && s.luta.ids.map(id => s.jogadores.find(q => q.id === id)).find(q => q && !q.online);
    if (outro) s.aguardando = outro.id;
  }
  function sai() {
    if (!sala) return;
    const s = sala, id = eu; sock.leave(s.codigo); sala = eu = null;
    remove(s, id, 'saiu da sala.');
  }
  function novoJogador(s, nome) {
    return { id: crypto.randomBytes(6).toString('hex'), token: crypto.randomBytes(18).toString('hex'), nome, char: null, pronto: false, online: true };
  }

  sock.on('criar', (d = {}, cb) => {
    const senha = String(d?.senha ?? '').slice(0, 40);
    if (senha.length < 4) return responde(cb, { erro: 'A senha precisa de pelo menos 4 caracteres.' });
    if (salas.size >= 100) return responde(cb, { erro: 'Servidor cheio. Tente mais tarde.' });
    sai();
    const sal = crypto.randomBytes(16);
    const s = { codigo: codigoNovo(), nome: limpo(d.sala, 24) || 'Sala de briga', sal, senha: chave(senha, sal), mapa: 0, repetir: false, fase: 'lobby', jogadores: [], luta: null, aguardando: null };
    const j = novoJogador(s, limpo(d.jogador, 14) || 'Jogador 1');
    s.jogadores.push(j); s.anfitriao = j.id; salas.set(s.codigo, s);
    liga(s, j); responde(cb, { id: j.id, token: j.token, sala: publico(s) }); avisa(s);
  });
  sock.on('entrar', (d = {}, cb) => {
    if (erros >= 6) return responde(cb, { erro: 'Muitas tentativas. Recarregue a página e espere um pouco.' });
    const s = salas.get(limpo(d?.codigo, 6).toUpperCase());
    if (!s || !crypto.timingSafeEqual(s.senha, chave(String(d.senha ?? '').slice(0, 40), s.sal))) { erros++; return responde(cb, { erro: 'Código ou senha incorretos.' }); }
    if (s.jogadores.length >= 6) return responde(cb, { erro: 'Essa sala está cheia.' });
    sai();
    const j = novoJogador(s, limpo(d.jogador, 14) || 'Jogador ' + (s.jogadores.length + 1));
    s.jogadores.push(j); liga(s, j); responde(cb, { id: j.id, token: j.token, sala: publico(s) }); avisa(s);
  });
  sock.on('voltar', (d, cb) => {
    const s = salas.get(limpo(d?.codigo, 6).toUpperCase()), j = s && s.jogadores.find(q => q.token === d.token);
    if (!j) return responde(cb, { erro: 'Sua vaga expirou ou a sala foi fechada.' });
    liga(s, j); responde(cb, { id: j.id, sala: publico(s) }); avisa(s);
  });
  sock.on('escolher', k => {
    const j = jogador(); if (!j || sala.fase !== 'lobby' || !PERSONAGENS.includes(k)) return;
    const rival = sala.jogadores.slice(0, 2).find(q => q !== j);
    if (!sala.repetir && rival && rival.char === k && sala.jogadores.indexOf(j) < 2) return sock.emit('aviso', 'O outro jogador já escolheu esse lutador.');
    j.char = k; j.pronto = false; avisa(sala);
  });
  sock.on('opcoes', d => {
    if (!anfitriao() || sala.fase !== 'lobby' || !d) return;
    if (Number.isInteger(d.mapa) && d.mapa >= 0 && d.mapa < MAPAS) sala.mapa = d.mapa;
    if (typeof d.repetir === 'boolean') { sala.repetir = d.repetir; const [a, b] = sala.jogadores; if (!d.repetir && a?.char && a.char === b?.char) { b.char = null; b.pronto = false; } }
    avisa(sala);
  });
  sock.on('pronto', v => { const j = jogador(); if (!j || sala.fase !== 'lobby' || !j.char) return; j.pronto = !!v; avisa(sala); });
  sock.on('iniciar', () => {
    if (!anfitriao() || sala.fase !== 'lobby') return;
    const par = sala.jogadores.slice(0, 2);
    if (par.length < 2 || !par.every(j => j.char && j.pronto && j.online)) return sock.emit('aviso', 'Os dois lutadores precisam estar prontos.');
    if (!sala.repetir && par[0].char === par[1].char) return sock.emit('aviso', 'Escolham lutadores diferentes.');
    comeca(sala, par.map(j => j.id), par.map(j => j.char));
  });
  sock.on('revanche', () => {
    if (!anfitriao() || sala.fase !== 'fim') return;
    const { ids, chars } = sala.luta;
    if (!ids.every(id => sala.jogadores.find(j => j.id === id)?.online)) return sock.emit('aviso', 'O outro lutador está desconectado.');
    comeca(sala, ids, chars);
  });
  sock.on('lobby', () => { if (anfitriao() && sala.fase === 'fim') paraSala(sala); });
  sock.on('tecla', (a, on) => { const i = vaga(); if (i >= 0 && ['left', 'right', 'up', 'down', 'weak', 'strong', 'block', 'special', 'taunt', 'zf', 'zb', 'dodge', 'run', 'lock'].includes(a)) sala.luta.motor.tecla(i, a, on ? 1 : 0); });
  sock.on('mira', a => { const i = vaga(); if (i >= 0 && Number.isFinite(a)) sala.luta.motor.mira(i, a); });
  sock.on('especial', n => { const i = vaga(); if (i >= 0 && Number.isInteger(n)) sala.luta.motor.especial(i, n); });
  sock.on('ping?', cb => typeof cb === 'function' && cb());
  sock.on('sair', sai);
  sock.on('disconnect', () => {
    const j = jogador(); if (!j || j.sock !== sock.id) return;
    const s = sala;
    j.online = false; j.pronto = false;
    if (s.luta && s.luta.ids.includes(j.id)) { s.luta.motor.solta(); if (s.fase === 'jogo') s.aguardando = j.id; }
    j.prazo = setTimeout(() => remove(s, j.id, 'não voltou a tempo.'), ESPERA);
    avisa(s);
  });
});
servidor.listen(PORTA, () => console.log('Briga em JG em http://localhost:' + PORTA));
