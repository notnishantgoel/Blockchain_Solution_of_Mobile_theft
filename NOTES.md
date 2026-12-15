# NOTES: how this DApp works (interview prep)

Written Dec 2026 while re-reading the code from the 2024 internship. Everything below is about the code as it is in this repo.

## 1. What it is

A shared lost-device registry. Anyone with a wallet can put a phone's IMEI on an on-chain blacklist, look it up, and remove it once the phone is found. The registry is the `IMEI` contract, deployed to Sepolia at
`0xfD1223742Dba1F1622166554d983F01396251214` (deployed 24 Jul 2024, the "resolve_delist issue new contract created" commit). The site is static HTML/JS on GitHub Pages and talks to the contract through MetaMask.

```
Browser (welcome.html + scripts.js)
   |  Web3.js v4  (loaded from the jsDelivr CDN, version not pinned)
   v
MetaMask (window.ethereum)  ->  Sepolia RPC  ->  IMEI contract
   ^
   | ABI and address are read at runtime from build/contracts/IMEI.json
```

## 2. The contract (`contracts/IMEI.sol`)

Compiled with solc 0.8.0 (`truffle-config.js`). The pragma allows `>=0.4.22 <0.9.0`.

### Data structures

```solidity
struct LostDevice { string imei; address reporter; uint256 timestamp; }
mapping(string => LostDevice) private lostDevices;  // O(1) lookup by IMEI
string[] private reportedImeis;                     // so the whole list can be read
```

- The **mapping** answers "is this IMEI reported, by whom, and when?" in O(1).
- The **array** exists because a Solidity mapping can't be iterated. It backs `getTotalReportedDevices()` and `getReportedImeis()`.
- `private` only stops other contracts from reading the variables. All chain storage is public: anyone can read every IMEI with an RPC call or a block explorer.

### Functions

| Function | Kind | What it does |
|---|---|---|
| `reportLostDevice(imei)` | tx | Requires `isValidIMEI` and no existing entry. Stores `{imei, msg.sender, block.timestamp}`, pushes the IMEI to the array, emits `DeviceReported`. |
| `getLostDevice(imei)` | view | Reverts with "IMEI not reported" if it's missing. Otherwise returns `(imei, reporter, timestamp)`. |
| `deviceExists(imei)` | view | `bytes(lostDevices[imei].imei).length > 0`. An unset struct has an empty string, which is the "not present" sentinel. |
| `delistDevice(imei)` | tx | Requires that it exists. `delete`s the mapping entry, swap-and-pops it out of the array, emits `DeviceDelisted`. |
| `getTotalReportedDevices()` | view | `reportedImeis.length` |
| `getReportedImeis()` | view | Returns the whole array. |
| `isValidIMEI(imei)` | internal pure | Requires length 15, then a Luhn checksum. |

### Validation: Luhn checksum

The 15th digit of an IMEI is a Luhn check digit. Going left to right over all 15 digits, double every digit at an odd index (positions 2, 4, …, 14, counting from 1). If the result is over 9, subtract 9 (`d % 10 + 1` gives the same answer for 10–18). Sum everything. The IMEI is valid if `sum % 10 == 0`.
Example: `490154203237518` is valid. Changing its last digit to `9` makes it invalid.

The same check runs in the browser (`isValidIMEI` in `scripts.js`) before any transaction is sent. That saves gas and gives a friendlier error. The on-chain check is the one that's actually enforced.

**Edge case worth knowing:** the contract checks length and checksum, but not that every character is a digit. A character below `'0'` underflows `uint8 - 48`, and 0.8.x turns that into a revert, so it's rejected. A character above `'9'` (such as `'A'`, which gives 17) is not rejected, so a crafted non-numeric string could pass the check on-chain. The frontend blocks it, because `parseInt` gives `NaN`. The fix is `require(c >= 0x30 && c <= 0x39)` inside the loop.

### Events

```solidity
event DeviceReported(string imei, address indexed reporter, uint256 timestamp);
event DeviceDelisted(string imei, address indexed reporter, uint256 timestamp);
```

`reporter` is `indexed`, so logs can be filtered by address. `imei` is not indexed, so you can't filter by IMEI with `eth_getLogs` and have to scan them. Making it `string indexed` would only store its keccak hash as the topic. Events are the cheap, permanent audit trail: after a delist, the storage is cleared but the `DeviceReported` log stays in history.
`DeviceDelisted`'s "reporter" field is really the delister (`msg.sender`), not the original reporter.

### Delist: swap-and-pop

```solidity
for (uint i = 0; i < reportedImeis.length; i++) {
    if (keccak256(bytes(reportedImeis[i])) == keccak256(bytes(_imei))) {
        reportedImeis[i] = reportedImeis[reportedImeis.length - 1];
        reportedImeis.pop();
        break;
    }
}
```

- Solidity can't compare strings with `==`, so it compares their keccak256 hashes.
- Shifting every later element left would cost O(n) storage writes. Instead it moves the last element into the gap and pops: two storage writes. The trade-off is that the array order changes.
- The **search** is still O(n) storage reads, so delist gas grows with the list. With thousands of IMEIs it could hit the block gas limit, or the frontend's fixed `gas: 300000`.
- Standard fix: store each IMEI's array index (`mapping(string => uint) indexOf`) for O(1) delist.

## 3. Design trade-offs (likely interview questions)

1. **`string` keys vs `bytes32` / `uint64`.** An IMEI has exactly 15 digits, so it fits in a `uint64` (< 2^64) or a `bytes32`. Strings are dynamic: hashing and storing them costs more gas, and the contract stores each IMEI three times (mapping key, struct field and array). A `uint64` key would make lookups, comparisons and storage much cheaper. The trade-off is that leading zeros would need handling (IMEIs usually start with a non-zero TAC, but it's worth saying).
2. **No access control.** Any address can report any IMEI, and any address can delist **any** IMEI, not only its own reports. In practice someone could delist a stolen phone. Fixes: `require(msg.sender == lostDevices[imei].reporter)` on delist, plus a whitelist of operators (OpenZeppelin `Ownable` or `AccessControl` with an `OPERATOR_ROLE`). The operator idea is what the frontend's "Network Operator Portal" login is meant to represent.
3. **Login/register is UI only.** `index.html`'s register and login forms are not connected to anything: register shows a success message, and any login goes to `welcome.html`. Credentials are not stored or checked. The real identity is the MetaMask account. Be upfront about this if asked.
4. **Privacy.** IMEIs are stored in plaintext on a public chain. Storing `keccak256(imei)` with a salt, or only hashes, would keep a lookup service possible without publishing raw IMEIs. Combined with the reporter address this links wallets to devices.
5. **Unbounded `getReportedImeis()`.** It returns the whole array. It's free to call off-chain, but on a large list it can exceed RPC response or gas limits. Pagination (`offset, limit`) or rebuilding the list from events off-chain would scale better.
6. **Duplicate check.** `require(!deviceExists())` stops double reporting. After a delist the IMEI can be reported again, by anyone.
7. **Public testnet.** Sepolia is free and public (Proof of Stake). There's no real value at stake, and anyone can read and write. A real deployment would use a permissioned chain or an operator whitelist.

## 4. Frontend (`index.html`, `welcome.html`, `scripts.js`)

- `index.html`: the operator login/register screen (UI only, see above). On screens 730 px wide or less it redirects straight to `welcome.html`, so the app works on mobile.
- `welcome.html`: one IMEI input with five buttons: Report, Get Details, Check if Reported, Delist, Total. There's also a History panel and a loading spinner.
- `scripts.js` flow:
  1. On `load`, `initialize()` checks for `window.ethereum`. If there's no wallet it alerts and opens metamask.io.
  2. `eth_requestAccounts` asks MetaMask to connect, then `web3.eth.getAccounts()`.
  3. Fetches `build/contracts/IMEI.json` and picks `networks[<chainId>]`. That's how one frontend works on Sepolia (11155111) or a local chain: whichever network MetaMask is on, the matching address is used. Wrong network → error "Contract address not found for network ID".
  4. `new web3.eth.Contract(abi, address)`. Reads use `.call()` (free, no MetaMask popup). Writes use `.send({from, gas: 300000})` (MetaMask asks for approval).
  5. Before sending, `reportLostDevice` validates with Luhn and calls `deviceExists` first, so obvious failures never cost gas. `delistDevice` checks existence first too.
  6. History: on load, reads `getReportedImeis()` from the chain and caches it in `localStorage`. The chain is the source of truth, and the cache is only for display.
- Small bugs seen while re-reading:
  - In `getLostDeviceDetails`, the spinner is not hidden when the IMEI doesn't exist.
  - The Web3.js `<script>` loads the latest version from the CDN with no version pinned, so a future major version could break the site.
  - IMEIs are put into `innerHTML` with template strings. They're length-limited, but it's an XSS pattern to avoid.

## 5. Running locally (what was done in Dec 2026)

See `README.md` for the commands. In short: Truffle 5.11.5 and Ganache 7.9.2 are installed **inside the project** (`npx truffle …`). `truffle test` runs `test/imei.test.js` against an in-memory chain. `truffle migrate --network development` deploys to a local Ganache at 127.0.0.1:8545 (chain id 1337), and the frontend picks that address from `IMEI.json`.
