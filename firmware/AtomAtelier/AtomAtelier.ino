#include <Wire.h>
#include <Adafruit_NeoPixel.h>
#include <SparkFun_BMI270_Arduino_Library.h>

// Broches et paramètres de l’Atom Matrix.
constexpr uint8_t ledPin = 27;
constexpr uint8_t buttonPin = 39;
constexpr uint8_t i2cDataPin = 25;
constexpr uint8_t i2cClockPin = 21;
constexpr uint8_t sensorAddress = 0x68;
constexpr size_t pixelCount = 25;
constexpr unsigned long serialBaudRate = 115200;

Adafruit_NeoPixel matrix(pixelCount, ledPin, NEO_GRB + NEO_KHZ800);
BMI270 bmi270;
const char *sensorName = "Aucun";

// Les trois accélérations (g), puis les trois vitesses de rotation (°/s).
float axes[6];

// Les indices correspondent aux chiffres envoyés par la console.
// 0 éteint une LED. Les autres couleurs sont rouge, vert, bleu, cyan, magenta, jaune.
constexpr uint32_t colors[] = {
  0x000000, 0xFF0000, 0x00FF00, 0x0000FF, 0x00FFFF, 0xFF00FF, 0xFFFF00
};
char pixels[pixelCount + 1] = "0101011111111110111000100";  // Cœur au démarrage.

// Le port série peut livrer une commande en plusieurs morceaux.
constexpr char commandPrefix[] = "PIX ";
constexpr size_t prefixLength = sizeof(commandPrefix) - 1;
char command[36];
size_t commandLength = 0;
bool commandTooLong = false;
uint32_t nextSample = 0;

bool readRegisters(uint8_t firstRegister, uint8_t *data, uint8_t size) {
  Wire.beginTransmission(sensorAddress);
  Wire.write(firstRegister);
  // Garder le bus actif entre le choix du registre et la lecture.
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(sensorAddress, size) != size) return false;

  for (uint8_t index = 0; index < size; ++index) {
    data[index] = Wire.read();
  }
  return true;
}

bool writeRegister(uint8_t address, uint8_t value) {
  Wire.beginTransmission(sensorAddress);
  Wire.write(address);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

void startSensor() {
  // Sur la carte de l’atelier (COM9), le registre WHO_AM_I (0x75) a renvoyé 0x19 :
  // c’est un MPU6886. Les six mesures ont ensuite été vérifiées par USB.
  // Le BMI270 est annoncé par M5Stack pour l’Atom Matrix v1.1. On garde son pilote
  // pour les cartes qui en sont équipées. Il est essayé si le MPU6886 n’est pas reconnu.
  // Les deux capteurs utilisent la même adresse I²C (0x68).
  uint8_t chipId;
  if (readRegisters(0x75, &chipId, 1) && chipId == 0x19) {
    if (!writeRegister(0x6B, 0x80)) return;  // Réinitialiser le MPU6886.
    delay(100);
    if (!writeRegister(0x6B, 0x01)) return;  // Le réveiller et sélectionner son horloge.
    delay(10);

    // Régler les plages à ±4 g et ±500 °/s, puis configurer le filtre.
    if (writeRegister(0x1C, 0x08) && writeRegister(0x1B, 0x08) &&
        writeRegister(0x1A, 0x03)) {
      sensorName = "MPU6886";
    }
  } else if (bmi270.beginI2C(sensorAddress, Wire) == BMI2_OK) {
    sensorName = "BMI270";
  }
}

bool readAxes() {
  if (strcmp(sensorName, "MPU6886") == 0) {
    // Une lecture depuis 0x3B ramène sept valeurs signées sur deux octets :
    // accélération X/Y/Z, température, puis rotation X/Y/Z.
    uint8_t raw[14];
    if (!readRegisters(0x3B, raw, sizeof(raw))) return false;

    for (int axis = 0; axis < 6; ++axis) {
      const bool isRotation = axis >= 3;
      const int offset = 2 * axis + (isRotation ? 2 : 0);  // Sauter la température.
      const int16_t rawValue = int16_t((uint16_t(raw[offset]) << 8) | raw[offset + 1]);
      const float fullScale = isRotation ? 500.0f : 4.0f;
      axes[axis] = rawValue * fullScale / 32768.0f;
    }
    return true;
  }

  if (strcmp(sensorName, "BMI270") != 0 || bmi270.getSensorData() != BMI2_OK) return false;
  // La bibliothèque BMI270 fournit déjà les mesures en g et en °/s.
  axes[0] = bmi270.data.accelX;
  axes[1] = bmi270.data.accelY;
  axes[2] = bmi270.data.accelZ;
  axes[3] = bmi270.data.gyroX;
  axes[4] = bmi270.data.gyroY;
  axes[5] = bmi270.data.gyroZ;
  return true;
}

void paint() {
  // Charger les 25 couleurs dans l’ordre des lignes, puis les appliquer ensemble.
  for (size_t i = 0; i < pixelCount; ++i) {
    matrix.setPixelColor(i, colors[pixels[i] - '0']);
  }
  matrix.show();
}

void runCommand() {
  // Une ligne valide contient « PIX » suivi d’une espace, puis 25 chiffres de 0 à 6.
  // Le dessin précédent reste affiché si une partie de la commande est invalide.
  const size_t expectedLength = prefixLength + pixelCount;
  if (strlen(command) != expectedLength || strncmp(command, commandPrefix, prefixLength) != 0) {
    return;
  }
  for (size_t i = prefixLength; i < expectedLength; ++i) {
    if (command[i] < '0' || command[i] > '6') return;
  }
  memcpy(pixels, command + prefixLength, pixelCount);
  paint();
}

void readSerialCommands() {
  while (Serial.available()) {
    const char character = Serial.read();
    if (character == '\n') {
      // Ne traiter que les lignes complètes. Ignorer une ligne trop longue en entier.
      command[commandLength] = '\0';
      if (!commandTooLong) runCommand();
      commandLength = 0;
      commandTooLong = false;
    } else if (character != '\r') {
      // Accepter aussi les fins de ligne Windows (CRLF).
      if (commandLength < sizeof(command) - 1) {
        command[commandLength++] = character;
      } else {
        commandTooLong = true;
      }
    }
  }
}

void sendTelemetry(uint32_t now) {
  bool valid = readAxes();
  const bool buttonPressed = digitalRead(buttonPin) == LOW;

  // Une ligne JSON par mesure. « pixels » confirme le dernier dessin appliqué.
  Serial.printf("{\"v\":2,\"ms\":%lu,\"pixels\":\"%s\",\"btn\":%d,\"sensor\":\"%s\",\"imu\":",
                (unsigned long)now, pixels, buttonPressed, sensorName);
  if (valid) {
    Serial.printf("[%.4f,%.4f,%.4f,%.2f,%.2f,%.2f]",
                  axes[0], axes[1], axes[2], axes[3], axes[4], axes[5]);
  } else {
    Serial.print("null");
  }
  Serial.println("}");
}

void setup() {
  Serial.begin(serialBaudRate);
  pinMode(buttonPin, INPUT);
  matrix.begin();
  matrix.setBrightness(20);
  paint();
  Wire.begin(i2cDataPin, i2cClockPin, 400000);
  startSensor();
}

void loop() {
  readSerialCommands();

  // Publier à 20 Hz sans delay(), pour continuer à recevoir les dessins entre deux mesures.
  // La différence signée gère le retour à zéro du compteur millis().
  const uint32_t now = millis();
  if (int32_t(now - nextSample) < 0) return;
  nextSample = now + 50;
  sendTelemetry(now);
}
