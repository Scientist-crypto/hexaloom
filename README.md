# who melted it? 🍫

a party game for your phone. your table is looking after a chocolate bar, but one of you is secretly melting it 🔥

**play it here: [who-melted-it.onrender.com](https://who-melted-it.onrender.com)** (give it a minute if it's been asleep)

![the big screen with the QR code](docs/bigscreen.png)

## how to play

1. scan the QR code, pick a name
2. check if you're the melter (don't show anyone lol)
3. each round a few people get the chocolate and press COOL or MELT
4. everyone sees if it melted, but not who did it 👀
5. after 4 rounds: argue, then vote someone out

catch the melter and you win. blame the wrong person and they get away with it. if they melted less than 2 rounds they lose anyway, so they can't just hide.

![five phone screens: the secret role, cool or melt, it melted, the vote, and you win](docs/phones.png)

you need at least 5 people. big groups get split into tables, each with their own bar and their own melter.

## what's the chip for?

there's an ESP32 plugged into the laptop. it picks who the melters are, so even the host doesn't know. after the vote its light blinks faster and faster, then every phone finds out at the same time.

its BOOT button also runs the show. press it once to put the rules on the big screen while you explain, press it again to start.

no ESP32? the game still works, the laptop picks instead.

```text
phones  <-- wifi -->  laptop  <-- usb -->  ESP32
```

## run it

you need [Node](https://nodejs.org) 20 or newer.

```bash
cd web
npm install
npm start
```

open the host page link it prints, put it on the big screen and get everyone on the same wifi. for the chip, use Chrome and press **Connect the chip**.

want to try it alone? `npm run dev` gives you bots 🤖

- [more about the game, plus what to do if phones can't connect](web/README.md)
- [putting the code on the ESP32](firmware/README.md)
- [the full rules and how the laptop talks to the chip](PROTOCOL.md)

## what's in here

- `web/` the game, phone pages and big screen
- `firmware/` the ESP32 code
- `docs/` screenshots
