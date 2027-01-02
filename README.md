# RUNA

**An online RPG that began as text and became a 3D world. Play it free in your browser.**

[**▶ Play now**](https://playruna.vercel.app/jugar) · [Trailer](https://playruna.vercel.app/#demo) · [patch.gg](https://patch.gg/play/leocagli/runa) · [Leelo en español](README.es.md)

![The Runic Colossus slams both fists next to the hero](docs/screens/coloso-3d.jpg)

RUNA is the same game in two bodies. In a terminal it is an ASCII RPG. In the browser the
same rules draw a 3D world, and `Tab` switches between the two in the middle of a fight.

![The same arena as text](docs/screens/coloso-texto.jpg)

Nothing to install, no account. Keyboard on a computer, touch controls on a phone, in
English and Spanish.

## Awards

- 🏆 **Best Game** at Tripothon São Paulo, Tripo's hackathon (October 2026).
- 🏆 **Winner in the General track** at Aleph Hackathon 2026, where RUNA began as a terminal
  game ([announcement](https://lnkd.in/p/dcNJqtAk)).

## What you can do

**Choose your hero.** Seven bodies, and a creator for the clothes, the hair and the skin.
Your weapon, your shield and your helmet show on whoever you pick.

![Seven heroes: traveller, archer, barbarian, smith, dwarf, elf and mage](docs/screens/siete-heroes.jpg)

<img src="docs/screens/creador.jpg" width="460" alt="The hero creator" />

- **Answer your way.** King Aldren has a story for you, and the people of both kingdoms talk
  according to your game: whether they know you, whether you are hurt, what you wear.
- **Fight with your own style.** Sword, dagger, spear, war hammer, bow and crossbow hit at
  their own reach and rhythm. Learn six skills, and upgrade or temper your gear at the forge.
- **Go far.** Two rival kingdoms, a meadow with barbarian camps, a three level crypt, the
  frozen continent of Hyperborea and the seven floors of the tower of Babel.
- **Hire a companion.** Five adventurers walk the meadow. Any of them will fight at your side.
- **Wake the Runic Colossus.** The world boss marks its blows on the ground. Step out and
  strike back.
- **Meet other players.** Share a room, write to each other and duel in the Coliseum, browser
  to browser, with no game server.

|                                                                   |                                                 |
| ----------------------------------------------------------------- | ----------------------------------------------- |
| ![King Aldren waits for your answer](docs/screens/rey-aldren.jpg) | ![The weapon shop](docs/screens/armeria-3d.jpg) |

## Two chapters from the south of America

Two separate chapters leave from your city: press `B` for the boat south or `N` for the road
north. Each one opens with a screen that says what the source tells and what the game added.

**Sinulu**, the man of stone, from a tale of the Yagan people of Tierra del Fuego. Dodge his
stomp while the hummingbird aims at his eyes.

![Sinulu marks his stomp next to the hero](docs/screens/sinulu.jpg)

**The Carancho**, from a tale of the Pilagá people of Formosa. The bird is the one who wins;
you help him.

![The Carancho flies behind a beast with an iron forehead](docs/screens/carancho.jpg)

**The way home**, from the history of the Calchaquí valleys: in the 17th century, families
taken from their land walked back to it. Nobody gets hit in this one. You guide the caravan,
open the water and plant the maize.

![Golden maize on the terraces at the end of the way home](docs/screens/vuelta-a-casa.jpg)

Sources and decisions: [docs/sur.md](docs/sur.md) and [docs/norte.md](docs/norte.md) (Spanish).

## Controls

| Key             | In the browser                                                |
| --------------- | ------------------------------------------------------------- |
| `WASD`, arrows  | Move. Hold `Shift` to sprint, drag the mouse to turn the view |
| `E`             | Talk, use, enter, open a shop, challenge a player next to you |
| `F`             | Attack                                                        |
| `1` `2` `3`     | Skills, once you learn them                                   |
| `I` `C` `U` `M` | Inventory, skills, party, map                                 |
| `O` `Enter`     | Online room, write in the chat                                |
| `V`             | Wallet and PvP                                                |
| `Tab`           | Switch between 3D and text                                    |
| `Esc`           | Menu, or back                                                 |

The full list is in the game, in the menu, under Controls.

## RUNA on Stellar (testnet)

RUNA is an online RPG you play in the browser or in a terminal. Two players in the
same room can walk up to each other, challenge and fight in the Coliseum, browser to
browser, with no game server. **A duel can carry a stake: both players lock the same
amount in a Soroban contract before the fight, and the contract pays the winner.**

It is for people who already play each other for something and have to trust that the
loser will pay. Here the money is locked before the first blow.

**Play it:** <https://playruna.vercel.app/jugar>, nothing to install. To meet a friend,
both open the same room, for example `https://playruna.vercel.app/jugar?room=TEST42`.

How a staked duel goes:

1. Press `V`, connect [Freighter](https://www.freighter.app) on TESTNET with `C` and
   pick a stake with `B`: 1, 5 or 10 test XLM.
2. Walk up to a player and press `E`. They see the amount before they answer. With no
   wallet, they can still accept a duel without a stake.
3. Each side signs one deposit (`create_duel`, `accept_duel`). Before signing, the game
   reads the duel from the contract and checks the wallets, the amount, the hash of the
   rival's gear and the hash of the combat rules.
4. They fight. The loser signs the defeat (`concede`) and the contract pays the pot in
   that same transaction.

Stakes work in the browser version. The terminal has no wallet that signs, so its duels
carry no stake.

If somebody leaves or refuses to sign, the money does not get stuck. The winner can
claim the pot in the contract, and past each deadline anyone can send both stakes back
to their owners.

**What the contract does not do:** it does not watch the fight. A loser who lies in time
can turn the duel into a draw, but can never take the pot. The contract has not been
audited and only runs on testnet, with test XLM that has no value.

| On Stellar testnet    |                                                                                                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract              | [`CCMBF3Y7JJDE4O4XDVXOC4BG2PAABQLBLMXZTSAAND6C3YYZXVSPWE6B`](https://stellar.expert/explorer/testnet/contract/CCMBF3Y7JJDE4O4XDVXOC4BG2PAABQLBLMXZTSAAND6C3YYZXVSPWE6B) |
| Challenger's deposit  | [`9fdb70f6...`](https://stellar.expert/explorer/testnet/tx/9fdb70f6dadc6d72f1e15fbc572fbb7a1027cb767b734aca0dd23e3fa384620d) `create_duel`                              |
| Rival's deposit       | [`00221a51...`](https://stellar.expert/explorer/testnet/tx/00221a517877cddd67455fe68900b82df884d994d19a8dc9588a8338d0d34164) `accept_duel`                              |
| Loser pays the winner | [`6af515d0...`](https://stellar.expert/explorer/testnet/tx/6af515d021530f723e0d3c44c4586ed5db0c550c8ab3f2fbb5e3e22ed0c5294a) `concede`                                  |

Those three transactions come from one duel played by a script, not by two people: two
browsers open the real page, meet over WebRTC and fight, and a stand-in for the Freighter
extension signs with two new accounts funded by Friendbot. You can run it again:

```bash
npm install
node scripts/tripo-viewer.js --fetch-lib
node scripts/prueba-arena.mjs --only 9
```

To try a staked duel by hand, open the game in two browser profiles, each with Freighter
on testnet and an account funded by
[Friendbot](https://lab.stellar.org/account/fund). Add the same room to both addresses,
for example `http://127.0.0.1:4173/heroe?room=TEST42`, and follow the four steps above.

Where the code is: [`contracts/duel-arena`](contracts/duel-arena/src/lib.rs) (the
contract, 13 tests), [`lib/stake.js`](lib/stake.js) (the stake inside the game),
[`lib/duel-chain.js`](lib/duel-chain.js) and [`lib/stellar.js`](lib/stellar.js) (building,
simulating and sending transactions), and
[`scripts/navegador/firma-freighter.js`](scripts/navegador/firma-freighter.js) (signing
with Freighter). The game never asks for, sees or stores a secret key. More in
[docs/wallet.md](docs/wallet.md) (Spanish).

## How to run

You need [Node.js](https://nodejs.org) 22 or newer and Chrome or Edge. There is no
server to set up, no key and no environment variable.

```bash
git clone https://github.com/Bitcoindefi/runa.git
cd runa
npm install
npm run tripo:viewer -- --fetch-lib
npm run tripo:viewer
```

Then open <http://127.0.0.1:4173/heroe>. `npm install` takes about 2 GB of disk, most of
it for the terminal version. `--fetch-lib` downloads three.js and is only needed once.
The 3D models of the published game are not in this repository, so a clone draws people
and buildings as simple shapes; the rules, the duels and the stakes are the same.

To play in the terminal instead, in Spanish or English:

```bash
npm start -- --solo --lang en
```

Leave out `--solo` to see other players. The terminal needs at least 64x16 characters;
120x34 or more shows the map well. The guide to the terminal version is in
[docs/terminal.md](docs/terminal.md) (Spanish).

## Tests

```bash
npm test
npm run lint
```

`npm test` runs 769 tests with 16,879 assertions, and CI runs them on Linux, macOS and
Windows. `cargo test` inside `contracts/duel-arena` covers the contract.

## How it is built

The rules live in [`lib/`](lib), with no 3D in them. The terminal draws them
with [Bare](https://bare.pears.com) and bare-tui; the browser runs the same files and draws
them with three.js. That is why a fight is the same fight in both.

| Part                     | Where                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Game and screens         | [`lib/game.js`](lib/game.js), [`lib/render.js`](lib/render.js)                                                 |
| Maps                     | [`lib/map.js`](lib/map.js), [`lib/field.js`](lib/field.js)                                                     |
| Combat, skills and forge | [docs/combate.md](docs/combate.md), [docs/habilidades.md](docs/habilidades.md), [docs/forja.md](docs/forja.md) |
| The Colossus             | [docs/world-boss.md](docs/world-boss.md)                                                                       |
| Hyperborea and Babel     | [docs/chapter-zero/DEVLOG.md](docs/chapter-zero/DEVLOG.md)                                                     |
| The 3D page              | [docs/heroe-3d.md](docs/heroe-3d.md)                                                                           |
| Stakes and wallet        | [docs/wallet.md](docs/wallet.md)                                                                               |
| What comes next          | [docs/roadmap.md](docs/roadmap.md)                                                                             |

Want to help? Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

- People, heroes, monsters, weapons and landmarks: most of them made with
  [Tripo](https://www.tripo3d.ai). Six townspeople come from the
  [OpenGame Game Character Database](https://opengame.io/gcd).
- Scenery: CC0 packs by [Kenney](https://kenney.nl) and [KayKit](https://kaylousberg.com),
  listed in [assets/cc0](assets/cc0/README.md).
- Animation: Higgsfield, Tripo and the OpenGame animation set.
- Voices, music and sound effects: [ElevenLabs](https://elevenlabs.io).
- ASCII knights: adapted from classic references; the master knight keeps the `hjw`
  signature in the code.

How the first Tripo models entered the terminal: [docs/tripo-hackathon.md](docs/tripo-hackathon.md)
(Spanish).

## License

Apache-2.0 for the code. The Tripo and OpenGame models are not in this repository.
