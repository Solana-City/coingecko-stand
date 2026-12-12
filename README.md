# Sol City: The CoinGecko Stand

A pixel-art building on Solana where newcomers explore live crypto data.

**Try it in the city:** [solanacity.io/?at=coingecko-host](https://solanacity.io/?at=coingecko-host) drops you right in front of it.

![The CoinGecko stand, with live data on its five screens](docs/stand.png)

Crypto data pages are hard to read when you are new. The stand turns them into a place: walk up, look at the screens, talk to Gekko, and read the market in plain words.

| Prices | Token X-ray |
| --- | --- |
| ![Prices and trending tokens](docs/prices.png) | ![A token's public data, one sentence per check](docs/xray.png) |

![My Bag, shown on a public exchange wallet](docs/my-bag.png)

*My Bag, shown here on a public exchange wallet.*

## What it does

- **Mood Meter:** the Fear & Greed index as one face and one word.
- **Prices:** ten Solana tokens, today's trending pools, and a 7-day pixel chart for each token.
- **X-ray:** supply, freeze, liquidity, age and holders as a traffic light, with one plain sentence each.
- **My Bag:** connect a wallet to see what it holds, how today went, and its profit or loss.

The stand describes data. It is not financial advice.

## Run it

You need Node 20.9 or newer and a CoinGecko Pro API key.

```bash
npm install
cp .env.example .env.local   # then paste your key into COINGECKO_API_KEY
npm run dev
```

Open http://localhost:3000 and press **READ THE MARKET**.

Fear & Greed and My Bag use endpoints from the Analyst plan. Without access to them, the other views still work.

```bash
npm test            # parsers, against saved CoinGecko answers
npm run typecheck
```

## How CoinGecko API is used

Every number on the building and in the window comes from CoinGecko. The calls live in [`src/lib/coingecko/server.ts`](src/lib/coingecko/server.ts).

| Feature | Endpoint |
| --- | --- |
| Mood Meter | `/global/fear_and_greed_chart` |
| Prices | `/onchain/networks/solana/tokens/multi/{mints}` and `/onchain/simple/networks/solana/token_price/{mints}` |
| Trending | `/onchain/networks/solana/trending_pools` |
| 7-day chart | `/onchain/networks/solana/tokens/{mint}/ohlcv/day` |
| X-ray | `/onchain/networks/solana/tokens/{mint}/info` and `/onchain/networks/solana/tokens/{mint}?include=top_pools` |
| My Bag | `/onchain/wallets/{wallet}/balances` and `/onchain/wallets/{wallet}/pnl` |

The key stays on the server. Answers are cached and shared by all players, so a busy plaza does not mean more API calls.

## How Solana is used

- **On-chain data:** the X-ray works on any Solana token, by mint address.
- **Wallet:** My Bag reads the connected Solana wallet. It only needs the public address and never asks for a signature.
- **In Sol City:** players sign in with a Solana wallet, and their characters live on chain through MagicBlock Ephemeral Rollups. The X-ray also appears in the city's swap window, where players sign real swaps through Jupiter.

## Built from December 1, 2026

Sol City existed before the hackathon. The CoinGecko stand is a new, separate feature. These parts were built during the hackathon:

- the CoinGecko data layer and its API route
- the building and its five live screens
- Gekko, the NPC
- the window: Mood Meter, Prices, X-ray and My Bag
- the X-ray inside the city's swap window

This repository is the stand on its own, taken out of Sol City's private codebase so anyone can read and run it. Multiplayer, characters and swaps stay in the city. The plaza picture and a few small UI helpers come from the existing game.

## Where things are

| Path | What |
| --- | --- |
| `src/lib/coingecko/` | CoinGecko calls, parsing, tests |
| `src/app/api/coingecko/[view]/` | The one API route the browser talks to |
| `src/game/CoinGeckoStand.ts` | The live screens on the building (Phaser) |
| `src/ui/CoinGeckoPanel.tsx` | The window, plus `SwapXray` for the city's swap form |

## Credits

Data provided by [CoinGecko](https://www.coingecko.com/en/api). The CoinGecko name and logo belong to CoinGecko. Game art and code belong to [Sol City](https://solanacity.io).
