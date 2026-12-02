const express = require('express');
const { ExpressPeerServer } = require('peer');
const { networkInterfaces } = require('node:os');
const { join } = require('node:path');
const http = require('node:http');

const port = Number(process.env.ATELIER_PORT || 8787);
const app = express();
const server = http.createServer(app);
app.use('/signal', ExpressPeerServer(server, { path: '/' }));
app.get('/config.js', (_request, res) => {
  const interfaces = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    list.filter(n => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'))
        .map(n => ({name, origin: 'http://' + n.address + ':' + port})));
  interfaces.sort((a,b) => Number(/wi-fi|ethernet$/i.test(b.name)) - Number(/wi-fi|ethernet$/i.test(a.name)));
  res.type('js').set('Cache-Control', 'no-store').send('window.atelierLocal = ' + JSON.stringify({interfaces}) + ';');
});
app.use(express.static(join(__dirname, 'console', 'dist')));
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? 'Le port est déjà utilisé. Vérifiez la console ouverte sur localhost:' + port : error.message);
  process.exitCode = 1;
});
server.listen(port, '0.0.0.0', () => console.log('Console PC : http://localhost:' + port));

