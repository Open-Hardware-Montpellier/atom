'use strict';

const map = document.getElementById('network-map');
const svg = document.getElementById('network-lines');
const controls = document.getElementById('network-controls');
const nodes = Object.fromEntries([...map.querySelectorAll('[data-node]')].map(node => [node.dataset.node,node]));
const routes = {
  page: ['GitHub Pages envoie les fichiers du site',
    'Les deux navigateurs téléchargent la page, les scripts et les images. Les échanges de l’atelier commencent ensuite dans les navigateurs.',
    'GitHub Pages → téléphone et PC', '#77b9fd', [['pages','phone'],['pages','pc']]],
  signal: ['PeerJS Cloud présente les deux navigateurs',
    'Le QR contient l’identifiant du PC. Les navigateurs transmettent via PeerJS les informations nécessaires pour négocier la connexion WebRTC. Cette signalisation sert à établir le canal. Les dessins voyagent ensuite sur ce canal.',
    'Téléphone ↔ PeerJS Cloud ↔ PC', '#c2a8ff', [['phone','signal'],['signal','pc']]],
  stun: ['STUN aide à trouver une adresse accessible',
    'Derrière une box, un navigateur connaît son adresse locale. STUN lui indique aussi l’adresse et le port publics que le serveur observe. WebRTC teste ensuite les chemins possibles, et un chemin direct peut fonctionner.',
    'Téléphone et PC ↔ serveur STUN', '#f7d58a', [['phone','stun'],['pc','stun']]],
  direct: ['Le dessin passe directement d’un navigateur à l’autre',
    'Quand WebRTC trouve un chemin direct, le dessin arrive au PC par le canal de données. Le PC met les commandes en file puis les envoie à l’Atom Matrix par le câble USB.',
    'Téléphone → PC → Atom Matrix', '#82e6b3', [['phone','pc'],['pc','atom']]],
  turn: ['TURN transporte les paquets quand le direct échoue',
    'Certains réseaux bloquent la connexion directe. Si un serveur TURN est joignable, WebRTC peut l’utiliser pour relayer les paquets chiffrés entre le téléphone et le PC. C’est toujours le PC qui commande la carte par USB.',
    'Téléphone → TURN → PC → Atom Matrix', '#ffa477', [['phone','turn'],['turn','pc'],['pc','atom']]],
  return: ['Les mesures empruntent le chemin inverse',
    'L’Atom Matrix renvoie les mesures et les couleurs affichées par USB. Le PC les transmet à chaque téléphone sur sa propre connexion WebRTC. Ce trajet illustre une connexion directe ; avec TURN, le retour passe aussi par le relais.',
    'Atom Matrix → PC → téléphones', '#82e6b3', [['atom','pc'],['pc','phone']]],
  local: ['Le PC peut tout héberger sur le réseau de l’atelier',
    'Avec le lanceur local, le PC sert les fichiers et héberge le serveur de signalisation PeerJS. Les navigateurs essaient de se joindre sur le réseau local. Le lanceur ne configure aucun serveur STUN ou TURN.',
    'Téléphone ↔ PC sur le réseau local · PC ↔ Atom Matrix en USB', '#82e6b3', [['phone','pc'],['pc','atom']]]
};
let current = 'direct';
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const element = name => document.createElementNS('http://www.w3.org/2000/svg',name);
function point(node, bounds) {
  const box=nodes[node].getBoundingClientRect();
  return [box.left-bounds.left+box.width/2, box.top-bounds.top+box.height/2];
}
function draw() {
  const [, , , color, edges]=routes[current];
  const bounds=map.getBoundingClientRect();
  svg.replaceChildren();
  svg.setAttribute('viewBox','0 0 '+bounds.width+' '+bounds.height);
  const marker=element('marker');
  for(const [key,value] of Object.entries({id:'net-arrow',markerWidth:7,markerHeight:7,refX:6,refY:3.5,orient:'auto'})) marker.setAttribute(key,value);
  const tip=element('path'); tip.setAttribute('d','M0 0 L7 3.5 L0 7 Z'); tip.setAttribute('fill',color); marker.append(tip); svg.append(marker);
  edges.forEach(([from,to],i)=>{
    const [x,y]=point(from,bounds),[a,b]=point(to,bounds);
    const bend=(y===b && Math.abs(a-x)>bounds.width*.4)?-96:0;
    const dx=a-x,dy=b-y;
    const path=element('path');
    path.id='net-edge-'+i; path.classList.add('network-edge');
    path.setAttribute('stroke',color);
    path.setAttribute('stroke-dasharray', ['page','signal','stun'].includes(current)?'7 5':'none');
    const box=nodes[to].getBoundingClientRect();
    const cut=Math.min(dx?box.width/2/Math.abs(dx):Infinity,dy?box.height/2/Math.abs(dy):Infinity);
    path.setAttribute('d','M '+x+' '+y+' Q '+((x+a)/2)+' '+((y+b)/2+bend)+' '+(a-dx*cut)+' '+(b-dy*cut));
    path.setAttribute('marker-end','url(#net-arrow)');
    svg.append(path);
    if(motion.matches)return;
    const dot=element('circle'); dot.classList.add('network-packet'); dot.setAttribute('r','5');
    const move=element('animateMotion'); move.setAttribute('dur','1.4s'); move.setAttribute('begin',(i*.32)+'s'); move.setAttribute('repeatCount','indefinite'); move.setAttribute('path',path.getAttribute('d')); dot.append(move); svg.append(dot);
  });
}
function select(route) {
  current=route;
  const [title,text,path,,edges]=routes[route];
  document.getElementById('route-title').textContent=title;
  document.getElementById('route-text').textContent=text;
  document.getElementById('route-path').textContent=path;
  nodes.pages.firstElementChild.textContent=route==='local'?'PC local':'GitHub Pages';
  for(const [key,node] of Object.entries(nodes)) node.classList.toggle('active',edges.flat().includes(key));
  for(const button of controls.children) button.setAttribute('aria-pressed',String(button.dataset.route===route));
  draw();
}
controls.addEventListener('click',event=>{const route=event.target.closest('button')?.dataset.route;if(route)select(route);});
new ResizeObserver(draw).observe(map);
motion.addEventListener('change',draw);
select(current);
