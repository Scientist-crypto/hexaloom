# Who Melted It? firmware

The ESP32 stays plugged into the host laptop. It secretly picks the Melter at each table and gives
the verdict with a blink that gets faster and faster. It needs no Wi-Fi and no extra parts.

Run these commands from this folder.

## Set up

```bash
python3 -m venv .venv
```
```bash
.venv/bin/pip install platformio
```

The first build also downloads several GB of tools.

## Flash

Close the host page and any serial monitor, plug in the board, then:

```bash
.venv/bin/pio run -d esp32 -t upload
```

This is for the original ESP32. For other boards add `-e esp32s3`, `-e esp32c3` (RGB LED) or
`-e esp32c3mini` (Super Mini).

## Test

```bash
.venv/bin/pio device monitor -d esp32
```

Paste this line and press Enter:

```text
{"c":"pick","id":1,"tables":[6,7]}
```

The reply has two random seats, such as `{"e":"pick","id":1,"seats":[3,0]}`. Now paste:

```text
{"c":"verdict","id":2,"accused":[3,-1]}
```

The LED speeds up for 4 seconds, then the verdict arrives. Press Ctrl+C before opening the host page.

Press BOOT and you should see `{"e":"button"}`. If your board uses another pin, change `BUTTON_PIN` in
`esp32/platformio.ini`.

To run the tests that need no board:

```bash
.venv/bin/pio test -d esp32 -e native
```

## Problems

| Problem | Try |
|---|---|
| No port, or it comes and goes | Another cable (it must carry data), another USB socket, no hub. Check with `.venv/bin/pio device list`. |
| Stuck on "Connecting" | Hold BOOT until it starts writing. |
| Port is busy | Close the host page and the monitor. |
| Wrong port | Add `--upload-port` and the name from `device list`. |
| No reply | Paste the whole message as one line. Anything malformed is ignored. |
| LED does nothing | Set `LED_KIND`, `LED_PIN` and `LED_ON_LEVEL` in `esp32/platformio.ini`. Some boards only have a power light, and the game works without one. |

## Randomness

With Wi-Fi and Bluetooth off, the ESP32's random numbers are only
[truly random](https://docs.espressif.com/projects/esp-idf/en/v5.5.1/esp32/api-reference/system/random.html)
while an internal noise source is on. The firmware leaves it on, so adding ADC, I2S or radio code
would need a rethink.
