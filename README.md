# OHM · Atelier Atom Matrix

Pilotez les 25 LED de l’Atom Matrix, dessinez pixel par pixel et observez les mesures de mouvement en direct.

[Ouvrir la console OHM](https://open-hardware-montpellier.github.io/atom/)

![Console OHM avec l’aperçu de la matrice, le dessin multicolore et les graphiques des capteurs](docs/console-ohm.png)

## Lancer la démo

1. Sur le PC, ouvrez la console dans Chrome ou Edge, branchez l’Atom Matrix et cliquez sur **Connecter en USB**.
2. Sélectionnez le port de la carte. Si nécessaire, utilisez **Téléverser le firmware** depuis la console.
3. Cliquez sur **Télécommande** et scannez le QR code avec un ou plusieurs téléphones. Le PC envoie les dessins à la carte dans leur ordre d’arrivée.

Pour utiliser la démo sur le réseau local, lancez `Lancer atelier.cmd` sur le PC et connectez les téléphones au même réseau.

Pour essayer sans Atom Matrix, ouvrez la console et cliquez directement sur **Télécommande**. Les dessins sont synchronisés entre le PC et les téléphones associés. Branchez une Atom Matrix en USB pour piloter ses LED et afficher ses mesures.

La [télécommande publique](https://ohm.libre.ovh/atom/#station=open-hardware-montpellier-atom) rejoint la même station pour tout le monde. Pour l’ouvrir, cliquez sur **Télécommande** dans la console et laissez cet onglet ouvert. Cochez **Adresse aléatoire pour cette session** pour ouvrir une session distincte avec son propre lien. En réseau local, utilisez le QR code du lanceur pour rejoindre la station sur le réseau de l’atelier.

## Comprendre le montage

- [Arduino — Du code aux LED](https://open-hardware-montpellier.github.io/atom/arduino.html)
- [WebSerial — Le câble qui parle](https://open-hardware-montpellier.github.io/atom/webserial.html)
- [PeerJS — Du téléphone au PC](https://open-hardware-montpellier.github.io/atom/peerjs.html)

## Utilisation de ChatGPT

J’ai utilisé ChatGPT (GPT-6.2 Astra) pour réaliser ce projet.
