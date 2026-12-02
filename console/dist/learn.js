'use strict';

const $ = id => document.getElementById(id);
const drawing = '0101011111111110111000100';
const command = 'PIX '+drawing;
const lessons = {
  arduino: {
    nodes: [['USB','Entrée série'], ['ESP','ESP32'], ['LED','Matrice 5 × 5']],
    scenarios: [
      ['Allumer le cœur', [
        [0,'Une ligne arrive','Le navigateur envoie PIX, puis 25 chiffres. Le saut de ligne indique au programme que la commande est complète.',command+'\\n'],
        [1,'Vérifier le dessin','La fonction runCommand() vérifie le préfixe, la longueur et chaque chiffre. 0 éteint une LED. Les chiffres 1 à 6 choisissent une couleur.',"if (command[i] < '0' || command[i] > '6') return;"],
        [2,'Mettre les LED à jour','Le firmware lit les pixels dans l’ordre des lignes, en partant du coin supérieur gauche. Ici, 1 donne du rouge. matrix.show() applique les 25 couleurs.','matrix.setPixelColor(i, colors[pixels[i] - \'0\']);\nmatrix.show();']
      ]],
      ['Faire tourner la carte', [
        [1,'Lire le mouvement','Au démarrage, le programme détecte un MPU6886 ou un BMI270. Ensuite, readAxes() lit trois axes d’accélération et trois axes de rotation.','bool valid = readAxes();'],
        [0,'Renvoyer le résultat','Toutes les 50 ms, le firmware publie une ligne JSON avec les couleurs affichées, le bouton et les mesures.','nextSample = now + 50;']
      ]]
    ],
    quiz:['Que fait la carte si un chiffre vaut 9 ?', 'Elle ignore toute la commande. Le dessin précédent reste affiché.']
  },
  webserial: {
    nodes: [['PC','Navigateur'], ['USB','Câble série'], ['ESP','Atom Matrix']],
    scenarios: [
      ['Envoyer un dessin',[
        [0,'Choisir le port','Le clic ouvre le sélecteur du navigateur. Sur la station de l’atelier, l’Atom Matrix est sur COM9. Le navigateur ouvre le port à 115 200 bauds.','const p = await navigator.serial.requestPort();\nawait p.open({baudRate:115200});'],
        [1,'Transformer le texte en octets','TextEncoder transforme la commande en octets. Le navigateur l’écrit sur le port USB.','await writer.write(new TextEncoder().encode(commande));'],
        [2,'Recevoir sur l’ESP32','La carte lit les octets avec Serial.read() et traite la commande à la fin de la ligne.',command+'\\n']
      ]],
      ['Lire les capteurs',[
        [2,'Préparer une mesure','La carte envoie une ligne JSON. Voici un extrait des six axes, avec l’accélération en g puis la rotation en °/s.','{"imu":[0.02,0.01,0.98,0.1,0.0,0.2]}'],
        [1,'Rassembler les morceaux','Le navigateur reçoit parfois seulement une partie de la ligne. Il garde ce morceau en mémoire jusqu’au prochain saut de ligne.',"const lines = tail.split('\\n');\ntail = lines.pop();"],
        [0,'Mettre à jour la console','JSON.parse transforme le texte en données. La console affiche les courbes et le dessin confirmé par la carte.','const parsed = JSON.parse(line);']
      ]]
    ],
    quiz:['Que se passe-t-il si le moniteur série a déjà ouvert COM9 ?', 'Il faut fermer le moniteur ou libérer le port avant que la console puisse l’ouvrir.']
  },
  peerjs: {
    nodes: [['QR','Téléphone'], ['RTC','Canal WebRTC'], ['PC','Station USB']],
    scenarios: [
      ['Associer le téléphone',[
        [0,'Scanner le QR code','Le lien contient l’identifiant PeerJS de la station. Le téléphone sait ainsi quel navigateur contacter.','#station=identifiant-de-la-station'],
        [1,'Ouvrir le canal','PeerJS facilite la mise en relation. Le serveur de signalisation aide les navigateurs à établir le canal WebRTC.','peer.connect(remoteId, {reliable:true, serialization:\'json\'});'],
        [2,'Attendre la connexion','L’événement open indique que le canal peut transporter des données. Dans l’atelier, la station PC garde le port USB.','channel.on(\'open\', …);']
      ]],
      ['Peindre depuis le téléphone',[
        [0,'Envoyer le dessin','La télécommande envoie les 25 couleurs à la station quand tu relâches le doigt.','channel.send({type:\'set\',pixels});'],
        [2,'Relayer sur le câble','Le PC met les dessins en file d’attente dans l’ordre où il les reçoit, puis les envoie un par un en USB.','enqueueUSB(d.pixels);'],
        [0,'Recevoir la confirmation','Le PC relaie la télémétrie USB au téléphone. La télécommande attend le dessin renvoyé par la carte avant d’afficher la confirmation.','channel.send({type:\'frame\',frame:f});']
      ]]
    ],
    quiz:['Quel appareil est relié à l’Atom Matrix par USB ?', 'Le PC. Le téléphone envoie des messages à son navigateur via PeerJS.']
  }
};

const lesson = lessons[document.body.dataset.lesson];
const diagram = $('diagram');
const nodes = lesson.nodes.map(([symbol,label], i) => {
  const box = document.createElement('div');
  box.className = 'node';
  const icon = document.createElement('strong');
  if (symbol === 'LED') {
    icon.className = 'mini-leds';
    icon.setAttribute('aria-hidden','true');
    for (const pixel of drawing) {
      const led = document.createElement('i');
      if (pixel !== '0') led.className = 'on';
      icon.append(led);
    }
  } else {
    icon.textContent = symbol;
  }
  box.append(icon,label);
  diagram.append(box);
  return box;
});
diagram.style.setProperty('--nodes',nodes.length);
const packet = document.createElement('div');
packet.className = 'packet';
packet.hidden = true;
diagram.append(packet);

let scenario = 0, step = 0, previousNode, timer, animation;
function showStep() {
  const steps = lesson.scenarios[scenario][1];
  const [node,title,description,code] = steps[step];
  $('step-title').textContent = title;
  $('step-text').textContent = description;
  $('step-code').textContent = code;
  $('prev').disabled = step === 0;
  $('next').disabled = step === steps.length-1;
  nodes.forEach((element,i) => element.classList.toggle('active', i===node));
  const position = i => nodes[i].offsetLeft + nodes[i].offsetWidth/2 - 8;
  animation?.cancel();
  packet.hidden = false;
  packet.style.left = position(node)+'px';
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    animation = packet.animate([
      {left:position(previousNode ?? node)+'px',opacity:.25},
      {left:position(node)+'px',opacity:1}
    ], {duration:630,easing:'ease-in-out'});
  }
  previousNode = node;
}
function play(i) {
  clearInterval(timer);
  scenario = i; step = 0; previousNode = undefined;
  [...$('scenarios').children].forEach((button,j) => button.setAttribute('aria-pressed',j===i));
  showStep();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  timer = setInterval(() => {
    step++; showStep();
    if ($('next').disabled) clearInterval(timer);
  }, 2700);
}

lesson.scenarios.forEach(([label],i) => {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'outline';
  button.textContent = label;
  button.setAttribute('aria-pressed',i===0);
  button.addEventListener('click',() => play(i));
  $('scenarios').append(button);
});
$('prev').onclick = () => {clearInterval(timer); step--; showStep();};
$('next').onclick = () => {clearInterval(timer); step++; showStep();};
$('quiz-question').textContent = lesson.quiz[0];
$('quiz-answer').textContent = lesson.quiz[1];
window.addEventListener('resize',showStep);
showStep();
