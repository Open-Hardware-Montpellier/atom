const angle = document.getElementById('imu-angle');
const format = new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
function updateTilt() {
  const degrees = Number(angle.value);
  const radians = degrees * Math.PI / 180;
  document.getElementById('imu-angle-value').textContent = degrees+'°';
  document.getElementById('imu-board').style.transform = 'rotate('+degrees+'deg)';
  document.getElementById('imu-values').textContent =
    'X '+format.format(Math.sin(radians))+' g · Y 0,00 g · Z '+format.format(Math.cos(radians))+' g';
}
angle.addEventListener('input',updateTilt);
updateTilt();

const transactions = {
  identity: [
    ['START','0x68 écrire','0x75','START répété','0x68 lire','0x19','STOP'],
    'L’ESP32 choisit le registre WHO_AM_I à l’adresse 0x75, puis lit un octet. La valeur 0x19 a confirmé le MPU6886 sur la carte de l’atelier. Si le test échoue, le sketch essaie le pilote BMI270.'
  ],
  config: [
    ['START','0x68 écrire','0x1C','0x08','STOP'],
    'Le premier octet après l’adresse de la puce désigne le registre de configuration de l’accéléromètre. Le suivant règle sa plage à ±4 g. Une écriture similaire dans 0x1B règle le gyroscope sur ±500 °/s.'
  ],
  measure: [
    ['START','0x68 écrire','0x3B','START répété','0x68 lire','14 octets','STOP'],
    'À partir de 0x3B, le MPU6886 renvoie six octets d’accélération, deux de température et six de rotation. Le sketch saute la température. Le START répété sépare la sélection du registre de la lecture sans libérer le bus.'
  ]
};
const controls = document.getElementById('imu-registers');
const trace = document.getElementById('imu-trace');
function showTransaction(key) {
  const [steps,explanation] = transactions[key];
  for (const button of controls.children) button.setAttribute('aria-pressed',String(button.dataset.register===key));
  trace.replaceChildren(...steps.map(label => {
    const step = document.createElement('li');
    step.textContent = label;
    return step;
  }));
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    [...trace.children].forEach((step,i) => step.animate(
      [{background:'#b9e8d2',transform:'translateY(-3px)'},{background:'#e5eee7',transform:'translateY(0)'}],
      {duration:420,delay:i*120,fill:'backwards'}
    ));
  }
  document.getElementById('imu-explanation').textContent = explanation;
}
controls.addEventListener('click',event => {
  const key = event.target.closest('button')?.dataset.register;
  if (key) showTransaction(key);
});
showTransaction('identity');
