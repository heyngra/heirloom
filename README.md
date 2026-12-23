<img src=".github/thumbnail.png" alt="Heirloom played in the Minecraft server list">
<h1>Heirloom</h1>
Heirloom is a "game engine" made to work inside Minecraft's Server List. 

> [!NOTE]
> This project has been made for a YouTube video, however I don't have large plans on actievely maintaining it. I'm willing to merge PRs or fix some small issues, but don't expect me to fully dedicate myself to this project. Forking is very appreciated!
<h2>Why?</h2>
I think this idea sounds like a banger, and implementing it to a real life is a must. Also, it felt like a cool practice for looking how Minecraft protocol works
<h2>Usage</h2>

1. Download Heirloom for Windows, Linux or Mac from [Releases](../../releases), unpack it and run it.
2. Pick Start in the menu.
3. Add the five addresses it shows to your server list, in the same order.
4. Write your story in the editor, which opens in your browser, and press "Go live".

<h2>Playing with friends</h2>
Your friends need to reach your computer or server on the Minecraft port, 25565 by default. There are two ways to give them five addresses:

- With a domain, point the names `story`, `a`, `b`, `c` and `d` at your server, for example `story.example.com`.
- Without a domain, turn on "A port for each row" in the menu. Heirloom then uses five ports in a row, 25565 to 25569 by default.

If you use a tunnel, it has to support PROXY protocol. Turn it on there, and turn on "Behind a tunnel" in the menu. The editor only opens on the computer that runs Heirloom.

<h2>Building</h2>

You need [Bun](https://bun.com) 1.5 or newer.

```sh
bun install
bun start          # run from source
bun test
bun run build      # build for your system
bun run build:all  # build for Windows, Linux and Mac
```

<h2>License</h2>
This project is licensed with MIT. Check LICENSE for more details. Minecraft's dirt texture and the fonts are not covered by it, check NOTICE for those.

Heirloom is not made by or connected with Mojang or Microsoft.
