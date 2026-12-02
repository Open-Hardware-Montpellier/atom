'use strict';
const $ = id => document.getElementById(id);
const remoteId = new URLSearchParams(location.hash.slice(1)).get('station');
const local = window.atelierLocal;
const patterns = new Map(Object.entries({
  'Cœur':'01010 11111 11111 01110 00100',
  'Sourire':'00000 01010 00000 10001 01110',
  'Flèche':'00100 01110 10101 00100 00100',
  'Éclair':'00110 01100 11111 00110 01100',
  'Éteint':'00000 00000 00000 00000 00000'
}).map(([name, rows]) => [parseInt(rows.replaceAll(' ', ''), 2), name]));
const palette = [
  ['Rouge','#ff0000'], ['Vert','#00ff00'], ['Bleu','#0000ff'],
  ['Cyan','#00ffff'], ['Magenta','#ff00ff'], ['Jaune','#ffff00']
];
const blank = '0'.repeat(25);
const patternPixels = (mask, color) => Array.from({length:25}, (_,i) =>
  mask & (1 << (24-i)) ? String(color) : '0').join('');
const pixelMask = pixels => parseInt(pixels.replace(/[1-6]/g,'1'),2);
const validPixels = pixels => typeof pixels==='string' && /^[0-6]{25}$/.test(pixels);
const within = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
let selected = patternPixels([...patterns.keys()][0],1);
let brush = 1;
let stroke = null;
let frame = null, lastSeen = 0, pending = null, history = [];
let port, reader, writer, readTask, closing = false;
let peer, channel, peerStarting = false, connectTimeout, signalTimeout;
const phones = new Set();
const commands = [];
let commandTimer;

function broadcast(data) {
  for (const phone of phones) {
    if (phone.open) phone.send(data);
  }
}
function updatePhoneCount() {
  const count = [...phones].filter(phone => phone.open).length;
  $('pair').querySelector('span').textContent = count
    ? count+' téléphone'+(count===1?' associé':'s associés')
    : 'Télécommande';
}

const message = text => { $('feedback').textContent = text; };
function connectionNotice(source, text, error=false) {
  const box=$(source+'-notice');
  if (box.textContent===text && box.classList.contains('error')===error) return;
  box.classList.toggle('error',error);
  box.hidden=!text;
  box.textContent=text;
}
function usbNotice(text, error=false) {
  connectionNotice('usb',text,error);
  if (!remoteId) broadcast({type:'usb-status',text,error});
}
function peerNotice(text, error=false) {
  connectionNotice('peer',text,error);
  if (!remoteId && error) {
    $('pairText').textContent=text;
    $('qr').replaceChildren(); $('link').hidden=true; $('copy').hidden=true;
  }
}


function dots(box, mask) {
  if (!box.childElementCount) {
    for (let i=0; i<25; i++) box.append(document.createElement('i'));
  }
  [...box.children].forEach((el,i) => el.classList.toggle('on', Boolean(mask & (1 << (24-i)))));
}
function reflectChoice() {
  const pixels = stroke ? stroke.pixels.join('') : selected;
  const mask = pixelMask(pixels);
  dots($('pixels'),mask);
  [...$('draw-grid').children].forEach((cell,i) => {
    const color = palette[Number(pixels[i])-1]?.[1] || '';
    cell.style.setProperty('--led',color);
    $('pixels').children[i].style.setProperty('--led',color);
    cell.setAttribute('aria-pressed',pixels[i]!=='0');
    cell.setAttribute('aria-label','Ligne '+(Math.floor(i/5)+1)+', colonne '+(i%5+1)+
      ' · '+(palette[Number(pixels[i])-1]?.[0] || 'Éteint'));
  });
  $('patternName').textContent = patterns.get(mask) || 'Motif libre';
  for (const el of $('presets').children) el.setAttribute('aria-pressed', Number(el.value) === mask);
  for (const el of $('colors').children) el.setAttribute('aria-pressed', Number(el.value) === brush);
}
for (const [mask,name] of patterns) {
  const b=document.createElement('button'), mini=document.createElement('span');
  b.className='preset'; b.value=mask; mini.className='mini'; dots(mini,mask);
  b.append(mini,name); b.onclick=()=>choose(patternPixels(mask,brush || 1)); $('presets').append(b);
}
for (const [index,[name,color]] of [...palette,['Gomme','#41534c']].entries()) {
  const b=document.createElement('button'); b.type='button'; b.className='swatch';
  b.value=(index+1)%7;
  b.title=name; b.setAttribute('aria-label',name); b.style.setProperty('--s',color);
  const icon=document.createElement('i');
  if (b.value==='0') {icon.textContent='×'; b.classList.add('eraser');}
  b.append(icon);
  b.onclick=()=>{brush=Number(b.value); reflectChoice();};
  $('colors').append(b);
}
const drawing = $('draw-grid');
for (let i=0; i<25; i++) {
  const cell = document.createElement('button');
  cell.type='button'; cell.value=i;
  cell.addEventListener('click', event => {
    if (event.detail!==0) return;
    const pixels=[...selected]; pixels[i]=String(brush); choose(pixels.join(''));
  });
  drawing.append(cell);
}
function markCell(cell) {
  stroke.pixels[Number(cell.value)]=stroke.color;
  reflectChoice();
}
drawing.addEventListener('pointerdown', event => {
  const cell = event.target.closest('button');
  if (!cell || stroke || event.button!==0) return;
  event.preventDefault();
  drawing.setPointerCapture(event.pointerId);
  stroke = {id:event.pointerId,pixels:[...selected],color:String(brush)};
  markCell(cell);
});
drawing.addEventListener('pointermove', event => {
  if (stroke?.id!==event.pointerId) return;
  const cell = document.elementFromPoint(event.clientX,event.clientY)?.closest('button');
  if (cell?.parentElement===drawing) markCell(cell);
});
drawing.addEventListener('pointerup', event => {
  if (stroke?.id!==event.pointerId) return;
  const pixels=stroke.pixels.join('');
  stroke=null;
  choose(pixels);
});
drawing.addEventListener('lostpointercapture', event => {
  if (stroke?.id!==event.pointerId) return;
  stroke=null;
  reflectChoice();
});
$('clear-drawing').onclick = () => choose(blank);
reflectChoice();
function choose(pixels) {
  selected=pixels; reflectChoice();
  if (!frame) { message('Aperçu local · connectez le module pour envoyer ce dessin.'); return; }
  pending={pixels,time:performance.now()};
  $('preview').textContent='Envoi…';
  if (remoteId && channel?.open) channel.send({type:'set',pixels});
  else if (!remoteId) enqueueUSB(pixels);
}
const serialOutput = $('serial-output');
let serialPaused = false;
if (!remoteId) $('serial-monitor').hidden = false;

function logSerial(direction, line) {
  if (serialPaused) return;
  const follow = serialOutput.scrollHeight - serialOutput.scrollTop - serialOutput.clientHeight < 16;
  $('serial-empty')?.remove();
  const entry = document.createElement('div');
  entry.className = 'serial-line '+direction.toLowerCase();
  const prefix = document.createElement('strong');
  prefix.textContent = direction+' ';
  entry.append(prefix,line.slice(0,1024));
  serialOutput.append(entry);
  if (serialOutput.childElementCount > 150) serialOutput.firstElementChild.remove();
  if (follow) serialOutput.scrollTop = serialOutput.scrollHeight;
}
$('serial-pause').onclick = () => {
  serialPaused = !serialPaused;
  $('serial-pause').textContent = serialPaused ? 'Reprendre' : 'Pause';
  $('serial-pause').setAttribute('aria-pressed',String(serialPaused));
};
$('serial-clear').onclick = () => serialOutput.replaceChildren();

function enqueueUSB(pixels) {
  if (!writer || !frame || !validPixels(pixels)) return;
  commands.push(pixels);
  if (commandTimer===undefined) void sendNextUSB();
}
async function sendNextUSB() {
  const pixels=commands.shift();
  if (pixels===undefined || !writer || !frame) {commandTimer=undefined;return;}
  // Give the Atom time to report each drawing before the next write.
  commandTimer=setTimeout(sendNextUSB,100);
  const line = 'PIX '+pixels;
  try {
    await writer.write(new TextEncoder().encode(line+'\n'));
    logSerial('TX',line);
  }
  catch {
    commands.length=0; pending=null;
    usbNotice('Écriture USB interrompue. Reconnectez le module.',true);
  }
}
function validFrame(f) {
  return f && f.v===2 && within(f.ms,0xffffffff) && validPixels(f.pixels)
    && (f.btn===0 || f.btn===1) && ['MPU6886','BMI270','Aucun'].includes(f.sensor)
    && (f.imu===null || (Array.isArray(f.imu) && f.imu.length===6 && f.imu.every(Number.isFinite)));
}
function receive(f) {
  if (!validFrame(f)) return;
  const first=!frame;
  frame=f; lastSeen=performance.now();
  if (first) { usbNotice(''); message('Module connecté · choisissez un motif ou une couleur.'); }
  if (pending && f.pixels===pending.pixels) {
    message('Confirmé par le module · '+(patterns.get(pixelMask(f.pixels)) || 'Dessin personnalisé'));
    pending=null;
  }
  if (pending && !commands.length && performance.now()-pending.time>5000) {pending=null; message('Commande non confirmée. Réessayez.');}
  if (!pending && selected!==f.pixels) {
    selected=f.pixels; reflectChoice();
  }
  $('preview').textContent=pending?'Envoi…':'Sur le module';
  $('status').classList.add('live'); $('status').lastChild.textContent=remoteId?' En direct':' USB connecté';
  document.querySelector('.sensors .tag').textContent=f.sensor;
  $('stream').textContent=f.imu?'Mesures en direct · 20 Hz':'Capteur indisponible';
  const btn=f.btn?'Appuyé':'Relâché';
  $('buttonState').textContent=btn;
  if (f.imu) {
    history.push(f.imu); if (history.length>120) history.shift();
  } else history=[];
  if (!remoteId) broadcast({type:'frame',frame:f});
}
function offline(note) {
  if (!remoteId) {
    commands.length=0;
    clearTimeout(commandTimer); commandTimer=undefined;
  }
  frame=null; pending=null; history=[]; $('status').classList.remove('live');
  $('status').lastChild.textContent=' Hors ligne'; $('preview').textContent='Aperçu';
  $('stream').textContent='En attente du module'; $('buttonState').textContent='—';
  document.querySelector('.sensors .tag').textContent='IMU 6 AXES'; if (note) message(note);
  if (!remoteId) broadcast({type:'offline'});
}
function drawChart(id, offset, minScale) {
  const c=$(id), w=c.clientWidth, h=c.clientHeight, dpr=window.devicePixelRatio || 1;
  if (!w || !h) return;
  if (c.width!==Math.round(w*dpr) || c.height!==Math.round(h*dpr)) {
    c.width=Math.round(w*dpr); c.height=Math.round(h*dpr);
  }
  const ctx=c.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h);
  const scale=Math.max(minScale,...history.flatMap(v=>v.slice(offset,offset+3).map(Math.abs)));
  const left=35, span=w-left-5;
  ctx.lineWidth=1;ctx.strokeStyle='#e2e8de';ctx.beginPath();
  for(let i=0;i<=8;i++){const x=left+span*i/8;ctx.moveTo(x,0);ctx.lineTo(x,h);}
  for(let i=1;i<=3;i++){const y=h*i/4;ctx.moveTo(left,y);ctx.lineTo(w,y);}ctx.stroke();
  ctx.fillStyle='#637366';ctx.font='10px Consolas, monospace';ctx.fillText('+'+Number(scale.toFixed(1)),3,11);ctx.fillText('0',3,h/2+3);ctx.fillText('−'+Number(scale.toFixed(1)),3,h-3);
  ['#e66c34','#25887a','#776bb4'].forEach((color,axis)=>{
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=1.8;
    history.forEach((v,i)=>{const x=left+span*(120-history.length+i)/119, y=h/2-v[offset+axis]*(h/2-5)/scale;
      if(i) ctx.lineTo(x,y); else ctx.moveTo(x,y);});ctx.stroke();
  });
}
function displayValues(id,offset) {
  const box=$(id); if (!box.childElementCount) for(let i=0;i<3;i++) box.append(document.createElement('b'));
  [...box.children].forEach((e,i)=>{const n=frame?.imu?.[i+offset];e.textContent='XYZ'[i]+' '+(n==null?'—':n.toFixed(offset?1:2).replace('.',','));});
}
function instruments() {
  if (frame && performance.now()-lastSeen>2400) {
    const note='Télémétrie interrompue. Vérifiez la connexion USB du PC.';
    offline(note); usbNotice(note,true);
  }
  drawChart('acc',0,1.25);drawChart('gyro',3,10);displayValues('accValues',0);displayValues('gyroValues',3);
  const v=frame?.imu;
  const roll=v?Math.atan2(v[1],v[2])*180/Math.PI:0, pitch=v?Math.atan2(-v[0],Math.hypot(v[1],v[2]))*180/Math.PI:0;
  $('roll').textContent=v?Math.round(roll)+'°':'—';$('pitch').textContent=v?Math.round(pitch)+'°':'—';
  $('bubble').style.visibility=v?'visible':'hidden';
  if(v) $('bubble').style.transform='translate('+Math.max(-20,Math.min(20,-v[0]*20))+'px,'+Math.max(-20,Math.min(20,v[1]*20))+'px)';
}
async function readSerial(p) {
  const dec=new TextDecoder();let tail='', failure='';
  try {
    while (!closing) {
      const {value,done}=await reader.read();if(done) break;
      tail+=dec.decode(value,{stream:true});
      const lines=tail.split('\n');tail=lines.pop();
      if(tail.length>2048) tail='';
      for(const line of lines){
        if (line.trim()) logSerial('RX',line.replace(/\r$/,''));
        if(!line.startsWith('{') || line.length>1024) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed?.v===1 && !frame) usbNotice('Ancien firmware détecté. Installez le firmware multicolore sur l’Atom Matrix.',true);
          else receive(parsed);
        } catch {/* Ignore partial boot or serial frames. */}}
    }
  } catch { failure='Liaison USB interrompue. Vérifiez le câble et reconnectez le module.'; }
  finally {
    const intentional=closing;
    reader.releaseLock();writer.releaseLock();reader=null;writer=null;
    try{await p.close();}catch{} port=null;closing=false;
    $('connect').disabled=false;$('connect').querySelector('span').textContent='Connecter en USB';
    offline();
    usbNotice(failure || 'USB déconnecté. Choisissez le port de l’Atom Matrix pour reprendre.', !intentional);
  }
}
async function toggleUSB() {
  if(!navigator.serial){usbNotice('USB indisponible dans ce navigateur. Sur le PC, ouvrez la console dans Chrome ou Edge sur localhost ou en HTTPS.',true);return;}
  const b=$('connect'); b.disabled=true;
  try {
    if(port && reader){closing=true;await reader.cancel();await readTask;return;}
    usbNotice('Choisissez le port USB de l’Atom Matrix.');
    const p=await navigator.serial.requestPort();
    await p.open({baudRate:115200});port=p;reader=p.readable.getReader();writer=p.writable.getWriter();
    b.querySelector('span').textContent='Déconnecter USB';usbNotice('Port ouvert · en attente du firmware Atom Atelier…');
    readTask=readSerial(p);
    setTimeout(()=>{if(port===p&&!frame&&!$('usb-notice').classList.contains('error')) usbNotice('Port ouvert, mais aucune télémétrie reçue. Vérifiez le port et le firmware Atom Atelier.',true);},4000);
  } catch(e){usbNotice(e.name==='NotFoundError'?'Aucun port USB sélectionné.':'Impossible d’ouvrir le port USB. Fermez l’autre onglet ou le moniteur série qui utilise le port, puis réessayez.',true);}
  finally{b.disabled=false;}
}

const dialog=$('dialog');
function pairingLink() {
  if(remoteId || !peer?.id) return;
  peerNotice('');
  const base=local ? $('network').value : location.href;
  if(!base){$('pairText').textContent='Connectez le PC au réseau Wi-Fi de l’atelier.';return;}
  const url=new URL(base);url.hash='station='+encodeURIComponent(peer.id);
  $('link').value=url.href;$('link').hidden=false;$('copy').hidden=false;
  const code=qrcode(0,'M');code.addData(url.href);code.make();
  $('qr').innerHTML=code.createImgTag(5,20,'QR de la télécommande');
  $('pairText').textContent=local?'Scannez ce code avec un téléphone sur le même réseau que le PC.':'Scannez ce code avec le téléphone pour rejoindre la station.';
}
if(local && !remoteId){
  for(const entry of local.interfaces){const o=new Option(entry.name+' · '+new URL(entry.origin).hostname,entry.origin);$('network').add(o);}
  $('networkLabel').hidden=local.interfaces.length<2;$('network').onchange=pairingLink;
}
function clearChannel(c,note){
  if(channel!==c) return;
  channel=null;
  peerNotice(note,true);
  if(remoteId){offline(note);$('connect').disabled=false;$('connect').querySelector('span').textContent='Rejoindre la station';}
  else {message(note);$('pair').querySelector('span').textContent='Télécommande';}
}
function attachPhone(c) {
  phones.add(c);
  c.on('open',()=>{
    updatePhoneCount();
    peerNotice('');
    if (frame) c.send({type:'frame',frame});
    else c.send({type:'usb-status',text:$('usb-notice').textContent || 'Le PC attend le module USB.',error:$('usb-notice').classList.contains('error')});
  });
  c.on('data',d=>{
    if (phones.has(c) && c.open && d?.type==='set') enqueueUSB(d.pixels);
  });
  const remove=()=>{
    phones.delete(c);
    updatePhoneCount();
  };
  c.on('close',remove);
  c.on('error',()=>{remove();c.close();});
}
function attachHost(c) {
  channel=c;
  c.on('open',()=>{
    if(channel!==c){c.close();return;}
    clearTimeout(connectTimeout);
    peerNotice('');
    $('connect').querySelector('span').textContent='Téléphone associé';
    $('connect').disabled=true;
    message('Téléphone associé · en attente du module USB.');
  });
  c.on('data',d=>{
    if(channel!==c || !d || typeof d!=='object')return;
    if(d.type==='frame') receive(d.frame);
    else if(d.type==='offline') offline('Le PC attend le module USB.');
    else if(d.type==='usb-status' && typeof d.text==='string') usbNotice(d.text.slice(0,250), d.error===true);
  });
  c.on('error',()=>clearChannel(c,'Connexion interrompue. Reconnectez le téléphone.'));
  c.on('close',()=>clearChannel(c,'Téléphone déconnecté.'));
}
function connectToHost() {
  if(channel?.open)return;
  if(channel){const old=channel;channel=null;old.close();}
  peerNotice('Connexion à la station PC…');
  const c=peer.connect(remoteId,{reliable:true,serialization:'json',label:'atom-atelier-v1'});
  if(!c) {peerNotice('Connexion impossible. Réessayez depuis la télécommande.',true);return;}
  attachHost(c);clearTimeout(connectTimeout);
  connectTimeout=setTimeout(()=>{if(channel===c&&!c.open){clearChannel(c,'Station injoignable. Vérifiez le réseau et réessayez.');c.close();}},12000);
}
function startPeer(){
  if(peer && !peer.destroyed && !peer.disconnected && peer.open){if(remoteId)connectToHost();else pairingLink();return;}
  if(peerStarting)return;
  peerNotice('Connexion au serveur PeerJS…');
  if (typeof Peer!=='function') {peerNotice('La bibliothèque PeerJS n’a pas chargé. Actualisez la page.',true);return;}
  if(peer)peer.destroy();
  peerStarting=true;
  if (!remoteId) $('pairText').textContent='Connexion au serveur PeerJS…';
  const options=local?{host:location.hostname,port:Number(location.port)||80,path:'/signal',secure:location.protocol==='https:',config:{iceServers:[]}}:{};
  let p;
  try { p=new Peer(options); }
  catch {peerStarting=false;peerNotice('Impossible de démarrer PeerJS dans ce navigateur.',true);return;}
  peer=p;
  signalTimeout=setTimeout(()=>{
    if(peer!==p || p.open)return;
    peerStarting=false; p.destroy();
    peerNotice('Le serveur PeerJS ne répond pas. Vérifiez que le lanceur tourne sur le PC et que les appareils sont sur le même réseau.',true);
  },8000);
  p.on('open',()=>{if(peer!==p)return;clearTimeout(signalTimeout);peerStarting=false;if(remoteId)connectToHost();else pairingLink();});
  p.on('connection',c=>{
    if(remoteId || c.label!=='atom-atelier-v1'){c.on('open',()=>c.close());return;}
    attachPhone(c);
  });
  p.on('disconnected',()=>{if(peer===p){peerStarting=false;if(!channel?.open)peerNotice('Signalisation interrompue. Relancez l’association.',true);}});
  p.on('error',e=>{
    if(peer!==p)return;clearTimeout(signalTimeout);peerStarting=false;
    const note=e.type==='peer-unavailable'?'Station introuvable. Scannez le QR affiché sur le PC.':'Connexion PeerJS indisponible. Vérifiez le réseau et réessayez.';
    peerNotice(note,true);
    if(channel && !channel.open){const old=channel;clearChannel(old,note);old.close();}
  });
}
$('pair').onclick=()=>{dialog.showModal();startPeer();};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('link').value);$('copy').textContent='Lien copié';}catch{$('link').select();}};
$('connect').onclick=remoteId?startPeer:toggleUSB;
$('flash').hidden=Boolean(remoteId);
$('flash').onclick=async()=>{
  $('flash').disabled=true;
  try {
    if (port && reader) {closing=true; await reader.cancel(); await readTask;}
    location.href='firmware.html';
  } catch {
    usbNotice('Impossible de libérer le port USB. Fermez la console avant de réessayer.',true);
  } finally { $('flash').disabled=false; }
};
if(remoteId){
  $('role').textContent='TÉLÉPHONE';$('pair').hidden=true;$('connect').querySelector('use').setAttribute('href','#phone');
  $('connect').querySelector('span').textContent='Rejoindre la station';$('subtitle').textContent='Télécommande de la matrice et mesures du module USB.';
  startPeer();
}
offline();instruments();setInterval(instruments,100);

