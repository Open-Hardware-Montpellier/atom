#include <Wire.h>
#include <Adafruit_NeoPixel.h>
#include <SparkFun_BMI270_Arduino_Library.h>

Adafruit_NeoPixel matrix(25, 27, NEO_GRB + NEO_KHZ800);
BMI270 imu;
const char *sensor = "Aucun";
float axes[6];

bool readRegisters(uint8_t reg, uint8_t *data, uint8_t size) {
  Wire.beginTransmission(0x68);
  Wire.write(reg);
  if (Wire.endTransmission(false) || Wire.requestFrom(uint8_t(0x68), size) != size) return false;
  for (uint8_t i = 0; i < size; ++i) data[i] = Wire.read();
  return true;
}

bool writeRegister(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(0x68);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

void startSensor() {
  uint8_t id;
  if (readRegisters(0x75, &id, 1) && id == 0x19) {
    if (!writeRegister(0x6B, 0x80)) return;
    delay(100);
    if (!writeRegister(0x6B, 1)) return;
    delay(10);
    // MPU6886 at ±4 g and ±500 degrees/s.
    if (writeRegister(0x1C, 0x08) && writeRegister(0x1B, 0x08)
        && writeRegister(0x1A, 3)) sensor = "MPU6886";
  } else if (imu.beginI2C(0x68, Wire) == BMI2_OK) sensor = "BMI270";
}

bool readAxes() {
  if (strcmp(sensor, "MPU6886") == 0) {
    uint8_t raw[14];
    if (!readRegisters(0x3B, raw, sizeof(raw))) return false;
    for (int i = 0; i < 6; ++i) {
      int offset = 2 * i + (i >= 3 ? 2 : 0); // Skip the temperature word.
      int16_t value = int16_t((uint16_t(raw[offset]) << 8) | raw[offset + 1]);
      axes[i] = value * (i < 3 ? 4.0f : 500.0f) / 32768.0f;
    }
    return true;
  }
  if (strcmp(sensor, "BMI270") || imu.getSensorData() != BMI2_OK) return false;
  axes[0] = imu.data.accelX; axes[1] = imu.data.accelY; axes[2] = imu.data.accelZ;
  axes[3] = imu.data.gyroX; axes[4] = imu.data.gyroY; axes[5] = imu.data.gyroZ;
  return true;
}
constexpr uint32_t colors[] = {0, 0xFF0000, 0x00FF00, 0x0000FF, 0x00FFFF, 0xFF00FF, 0xFFFF00};
char pixels[26] = "0101011111111110111000100";
char command[36];
size_t used = 0;
bool discard = false;
uint32_t nextSample = 0;

void paint() {
  for (int i = 0; i < 25; ++i) matrix.setPixelColor(i, colors[pixels[i] - '0']);
  matrix.show();
}

void runCommand() {
  if (strlen(command) != 29 || strncmp(command, "PIX ", 4)) return;
  for (int i = 4; i < 29; ++i) {
    if (command[i] < '0' || command[i] > '6') return;
  }
  memcpy(pixels, command + 4, 25);
  paint();
}

void setup() {
  Serial.begin(115200);
  pinMode(39, INPUT);
  matrix.begin();
  matrix.setBrightness(20);
  paint();
  Wire.begin(25, 21, 400000);
  startSensor();
}

void loop() {
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\n') {
      command[used] = 0;
      if (!discard) runCommand();
      used = 0;
      discard = false;
    } else if (ch != '\r') {
      if (used < sizeof(command) - 1) command[used++] = ch;
      else discard = true;
    }
  }
  uint32_t now = millis();
  if (int32_t(now - nextSample) < 0) return;
  nextSample = now + 50;
  bool valid = readAxes();
  Serial.printf("{\"v\":2,\"ms\":%lu,\"pixels\":\"%s\",\"btn\":%d,\"sensor\":\"%s\",\"imu\":",
                (unsigned long)now, pixels, digitalRead(39) == LOW, sensor);
  if (valid) {
    Serial.printf("[%.4f,%.4f,%.4f,%.2f,%.2f,%.2f]", axes[0], axes[1], axes[2], axes[3], axes[4], axes[5]);
  } else Serial.print("null");
  Serial.println("}");
}

