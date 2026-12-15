require('dotenv').config();
const path = require('path');
const fs = require('fs');
const HDWalletProvider = require('@truffle/hdwallet-provider');

// Use the solc 0.8.0 npm package in node_modules when present (no compiler download);
// otherwise Truffle fetches 0.8.0 itself.
const localSolc = path.join(__dirname, 'node_modules', 'solc');

module.exports = {
  networks: {
    // Local Ganache: `npm run chain` (127.0.0.1:8545, chain id 1337)
    development: {
      host: "127.0.0.1",
      port: 8545,
      network_id: "*",
    },
    sepolia: {
      provider: () => new HDWalletProvider(process.env.PRIVATE_KEY, process.env.ALCHEMY_API_URL),
      network_id: 11155111, // Sepolia's network ID
      gas: 5500000,
      gasPrice: 50000000000, // 50 Gwei
    },
  },
  compilers: {
    solc: {
      version: fs.existsSync(localSolc) ? localSolc : "0.8.0", // specify your Solidity version
    },
  },
};
