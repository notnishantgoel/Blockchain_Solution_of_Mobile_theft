# Decentralised App: Global IMEI Blacklist

A blockchain DApp where network operators can report a lost or stolen phone's IMEI to a shared on-chain blacklist, look it up, and delist it once the phone is recovered. Built by **Nishant Goel** during an internship at **MedSupervision (Jun–Jul 2024)**.

> **This repository is a mirror.** The original is [thenishantgoel/Blockchain_Solution_of_Mobile_theft](https://github.com/thenishantgoel/Blockchain_Solution_of_Mobile_theft). It was pushed from an older GitHub account I can no longer sign in to. The full git history is kept as is, and the 2024 commit dates are not rewritten. Commits after August 2025 were added in December 2026 (tests, notes, local tooling, this README). The contract source and frontend have not changed.

| | |
|---|---|
| Original repo | https://github.com/thenishantgoel/Blockchain_Solution_of_Mobile_theft |
| Live site (GitHub Pages) | https://thenishantgoel.github.io/Blockchain_Solution_of_Mobile_theft/ |
| Contract on Sepolia | [`0xfD1223742Dba1F1622166554d983F01396251214`](https://sepolia.etherscan.io/address/0xfD1223742Dba1F1622166554d983F01396251214), deployed 24 Jul 2024 in tx [`0xe43ee587…22db3b`](https://sepolia.etherscan.io/tx/0xe43ee58745a73f1843d69cc799967c4af1b44ef7fe853759f9409e4fd622db3b) |
| Paper | The DApp interface is featured in *Blockchain-based framework for global IMEI blacklist management and mobile device theft prevention*, Blockchain: Research and Applications (Elsevier), [doi:10.1016/j.bcra.2025.100409](https://doi.org/10.1016/j.bcra.2025.100409) |

**Stack:** Solidity 0.8.0 · Truffle · Web3.js · MetaMask · Ethereum Sepolia testnet · HTML/CSS/JS on GitHub Pages

## What's here

- `contracts/IMEI.sol`: the registry contract. `reportLostDevice` (15-character length plus Luhn checksum, rejects duplicates, stores reporter and timestamp), `getLostDevice`, `deviceExists`, `delistDevice` (swap-and-pop), `getTotalReportedDevices`, `getReportedImeis`. Emits `DeviceReported` and `DeviceDelisted`.
- `index.html` (operator login/register screen, UI only), `welcome.html` and `scripts.js` (the DApp: Web3.js plus MetaMask). The ABI and per-network address are read from `build/contracts/IMEI.json`.
- `build/contracts/IMEI.json`: the 2024 Truffle artifact. Its `deployedBytecode` matches the code at the Sepolia address byte for byte (see `proof/sepolia-read-output.json`).
- `test/imei.test.js`: 13 Truffle tests (added Dec 2026).
- `scripts/read-sepolia.js`: a read-only check of the live contract over a public RPC. It needs no key and sends no transactions.
- `NOTES.md`: how it works, with design trade-offs.
- `proof/`: test output, the live-contract read and screenshots.

## Run it locally

Needs Node.js 18+. Truffle, Ganache and solc 0.8.0 are dev dependencies, so nothing is installed globally.

```bash
npm install
npm run chain          # terminal 1: local Ganache at 127.0.0.1:8545, chain id 1337
npm test               # terminal 2: 13 tests
npm run migrate        # deploy to the local chain (adds network 1337 to build/contracts/IMEI.json)
npm run serve          # http://127.0.0.1:8000/welcome.html
npm run read-sepolia   # read the live Sepolia contract
```

To use the local site with MetaMask: add a network with RPC `http://127.0.0.1:8545` and chain id `1337`, then import one of the test accounts Ganache prints (local test ETH only). Then report, check, look up and delist an IMEI, for example `490154203237518`.

`npm run migrate` writes the local address into `build/contracts/IMEI.json`. Run `git checkout build/contracts/IMEI.json` before committing, to keep the original 2024 artifact.

Redeploying to Sepolia (`truffle migrate --network sepolia`) reads `PRIVATE_KEY` and `ALCHEMY_API_URL` from a `.env` file. That file is git-ignored and must never be committed.
