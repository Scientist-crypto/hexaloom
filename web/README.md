# Who melted it?

A party game for phones. Every table shares a bar of chocolate and one person is secretly melting it.
You need one laptop and at least five phones on the same Wi-Fi. The rules are in [PROTOCOL.md](../PROTOCOL.md).

## Run it

Node 20 or newer.

```bash
npm install
```

```bash
npm start
```

It prints three things: the host page, the address for players, and the host key.

1. Open the **host page** link on the laptop. The key is already in it. Put this page on the big screen.
2. Players join the same Wi-Fi as the laptop and scan the QR code, or type the address under it.
3. When five or more are in, press **How it works**. The rules stay up while you explain, for as long as you like.
4. Press **Start**.

A whole game takes about two and a half minutes, plus the time people need to find their table.

### If phones can't open the page

- Guest, office and school Wi-Fi often stops devices from talking to each other. Use a home router, or a phone hotspot with the laptop and all the players on it.
- macOS or Windows may ask whether Node can accept incoming connections. Say yes.
- If the laptop is on two networks, the printed address may be the wrong one. Set `PUBLIC_URL` to the right one.

## The chip

Plug the ESP32 into the laptop, open the host page in desktop **Chrome** or Edge **on that laptop, through the `localhost` link**, and press **Connect the chip**. Browsers only allow USB on `localhost` or `https`.
The **BOOT** button on the board then does the same as the big button on the page, so you can run the game from there.
The bottom of the page says whether the chip or the laptop is deciding. If the chip is missing or stops answering, the laptop takes over and the game carries on.

## Settings

| Variable     | What it does                                                         | If you leave it out        |
| ------------ | -------------------------------------------------------------------- | -------------------------- |
| `PORT`       | port to listen on                                                    | `8080`                     |
| `HOST_KEY`   | the host key                                                         | a new one each start       |
| `PUBLIC_URL` | address shown in the QR code, for example `https://melt.example.com` | the laptop's Wi-Fi address |

It is one Node process with everything in memory, so it can sit on any Node host that allows WebSockets. Run one copy only. Restarting it ends the game and everyone joins again.

### On Render

`render.yaml` in the top folder sets it up on [Render](https://render.com)'s free plan: choose **New > Blueprint** and pick this repo. When it's live, the host page link is in the service's logs.

The free plan falls asleep after 15 minutes with nobody connected and takes about a minute to wake, so open the host page early and leave it open. Render can also restart it at any time, which ends the game.

## Trying it alone

```bash
npm run dev
```

This adds **+5 bots** and **Fake chip** to the bottom of the host page. Neither exists under `npm start`.
Open `/?p=1`, `/?p=2` and so on for several players in one browser, and `/sheet` for every phone screen at once.

## Tests

```bash
npm test
```

```bash
npm run crowd
```

`crowd` plays one quick game with 60 phones on real sockets and keeps cutting their connections.

## Where things are

|               |                                                              |
| ------------- | ------------------------------------------------------------ |
| `rules.mjs`   | tables, crews, votes and who wins                            |
| `game.mjs`    | the phases of a game, and what each person is allowed to see |
| `names.mjs`   | cleaning up names, and the suggested ones                    |
| `room.mjs`    | sockets between the game, the phones and the host page       |
| `address.mjs` | the laptop's Wi-Fi address and the QR code                   |
| `server.mjs`  | serves the pages and starts everything                       |
| `public/`     | the pages, served as they are with no build step             |
| `dev/`        | bots, the fake chip and the crowd test                       |

## Credits

- [ws](https://github.com/websockets/ws) for WebSockets, MIT licence.
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) for the QR code, MIT licence.
- The lettering is [Rammetto One](https://github.com/googlefonts/RammettoFont), under the [SIL Open Font License 1.1](public/font-OFL.txt). The file here holds only the characters the game needs, and is renamed Wrapper Block because the licence reserves the original name for the original font.
