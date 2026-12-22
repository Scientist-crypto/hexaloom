# Rules and serial protocol

`web/` and `firmware/` both rely on this, so change them together.

A party game played on phones. Each table shares a chocolate bar; one player is secretly melting it.
Players scan a QR code: no app, no account. The host has one laptop, with an ESP32 plugged in by USB.
Players never touch the chip. It secretly picks the Melters and gives the verdict.

## Parts

- `web/`: game server, phone pages, host page, simulator.
- `firmware/`: the ESP32 code.

## Rules

- Players are split evenly into tables of 5 to 8, except that 9 players share one table.
  All tables play in step.
- Each table has exactly one Melter. Everyone else is a Chocolatier. Roles are private to each phone.
- 4 rounds. In each, the game picks a crew: 3 people at tables of 5-6, 4 people at tables of 7-8, 5 at a table of 9.
  Over the 4 rounds everyone at the table is picked at least twice.
- Crew members have 12 seconds to press COOL or MELT in secret. Only a Melter can really choose MELT:
  a Chocolatier's phone shows both buttons, so onlookers learn nothing, but MELT is refused.
  No press counts as COOL.
- The table then sees who was in the crew and whether it was melted, never who did it.
- After round 4: 30 seconds to argue, then 15 seconds to vote for one person at the table.
- Chocolatiers win if the Melter alone gets the most votes, or if fewer than 2 rounds were melted.
  Otherwise the Melter wins. A tie for most votes means nobody is caught.
- The server owns all state and decides everything. It never sends a role or secret choice to another
  player's phone, or to the host page's visible content, before the verdict.

## Serial link between the host page and ESP32

The host page uses Web Serial (desktop Chrome). 115200 baud, one JSON object per line, ending `\n`.
Each side ignores lines that are not valid JSON or that it does not recognise. Lines are at most 512 bytes.

| Host sends | ESP32 replies |
|---|---|
| `{"c":"hello"}` | `{"e":"hello","name":"hexaloom","v":2}` |
| `{"c":"pick","id":1,"tables":[6,7]}` | `{"e":"pick","id":1,"seats":[3,0]}` |
| `{"c":"verdict","id":2,"accused":[3,-1]}` | `{"e":"verdict","id":2,"guilty":[true,false]}` |
| `{"c":"idle"}` | none; LED returns to its resting pattern |

- `tables` lists each table's player count (1 to 20 tables). `seats` is one random seat per table, from 0.
  The ESP32 remembers these until the next `pick`.
- `accused` is the seat voted out at each table; -1 means nobody.
- `pick` is answered within 500 ms.
- `verdict`: the onboard LED blinks faster and faster for 4 seconds, then the reply is sent.
- `{"e":"button"}` is sent once each time BOOT is pressed. The host page treats it as a press of its
  big button: show the rules, start, move on, play again. It ignores a second press within 0.8 seconds.
- The ESP32 also sends `hello` once when it starts.

Fallback: if there is no reply to `pick` within 1.5 seconds or `verdict` within 6 seconds, or the chip is absent,
the server supplies the answer and the game continues. If the chip's verdict disagrees with the
server's record (for example after a reset), the server's record wins.
The host page shows plainly whether the chip or the laptop is in use.
