// Who Melted It? secret keeper. Talks to the host page over USB, one JSON object per line.
//
// Only protocol lines are ever sent: there is no debug output to confuse the host page.
#include <Arduino.h>
#include <bootloader_random.h>
#include <esp_random.h>
#include <keeper.h>

// LED_KIND values, set in platformio.ini
#define LED_NONE 0
#define LED_PLAIN 1  // an ordinary LED on LED_PIN, lit when the pin is LED_ON_LEVEL
#define LED_RGB 2    // one addressable (WS2812 style) LED on LED_PIN

// S3 and C3 boards may have two USB sockets: the chip's own (Serial) and one behind a USB-to-UART
// chip (Serial0). The host could be on either, so listen and answer on both.
#define TWO_PORTS ARDUINO_USB_CDC_ON_BOOT

namespace {

uint32_t hardwareRandom() { return esp_random(); }

keeper::Keeper game(hardwareRandom);
keeper::LineReader reader;
keeper::Button boot;
#if TWO_PORTS
keeper::LineReader reader0;
#endif

void sendLine(char* text, size_t len) {
  if (len == 0) return;
  text[len++] = '\n';  // one write, so a line is never split by anything else
  Serial.write(reinterpret_cast<const uint8_t*>(text), len);
#if TWO_PORTS
  Serial0.write(reinterpret_cast<const uint8_t*>(text), len);
#endif
}

void listen(Stream& port, keeper::LineReader& lines) {
  char out[keeper::kMaxReply + 1];
  // Bounded, so a flood of input cannot freeze the LED or hold up a verdict.
  for (int i = 0; i < 1024 && port.available() > 0; ++i) {
    if (lines.push(static_cast<char>(port.read()))) {
      sendLine(out, game.receive(lines.line(), lines.length(), millis(), out));
    }
  }
}

void showLed(bool on, bool dramatic) {
  static int shown = -1;
  const int want = on ? (dramatic ? 2 : 1) : 0;
  if (want == shown) return;  // only touch the LED when it changes
  shown = want;
#if LED_KIND == LED_PLAIN
  digitalWrite(LED_PIN, on ? LED_ON_LEVEL : !LED_ON_LEVEL);
#elif LED_KIND == LED_RGB
  if (!on) rgbLedWrite(LED_PIN, 0, 0, 0);
  else if (dramatic) rgbLedWrite(LED_PIN, 90, 8, 0);  // hot orange
  else rgbLedWrite(LED_PIN, 12, 5, 1);                // dim cocoa
#endif
}

}  // namespace

void setup() {
  // With Wi-Fi and Bluetooth off, esp_random() is only truly random while this is on. It stays on
  // for good, which is allowed because nothing here uses the ADC, I2S, Wi-Fi or Bluetooth.
  bootloader_random_enable();

#if LED_KIND == LED_PLAIN
  pinMode(LED_PIN, OUTPUT);
#endif

  pinMode(BUTTON_PIN, INPUT_PULLUP);

  Serial.setRxBufferSize(2048);  // buffer sizes must be set before begin
#if TWO_PORTS
  Serial.setTxBufferSize(2048);
#endif
  Serial.begin(115200);
#if TWO_PORTS
  Serial.setTxTimeoutMs(0);  // never wait for a computer that is not on this port
  Serial0.setRxBufferSize(2048);
  Serial0.begin(115200);
#endif

  // The chip's built-in start-up text comes first. A blank line keeps it apart from ours.
  char out[keeper::kMaxReply + 1] = "";
  Serial.write('\n');
#if TWO_PORTS
  Serial0.write('\n');
#endif
  sendLine(out, keeper::Keeper::hello(out));
}

void loop() {
  listen(Serial, reader);
#if TWO_PORTS
  listen(Serial0, reader0);
#endif

  char out[keeper::kMaxReply + 1];
  sendLine(out, game.tick(millis(), out));
  if (boot.pressed(digitalRead(BUTTON_PIN) == LOW, millis())) sendLine(out, keeper::buttonLine(out));
  showLed(game.ledOn(millis()), game.dramatic());
  delay(1);
}
