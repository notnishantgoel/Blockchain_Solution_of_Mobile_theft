// Read-only check of the live IMEI contract on Sepolia. No private key and no transactions.
// Usage: node scripts/read-sepolia.js [rpcUrl]
const { Web3 } = require('web3');
const artifact = require('../build/contracts/IMEI.json');

const RPC = process.argv[2] || process.env.SEPOLIA_RPC || 'https://sepolia.drpc.org';
const { address, transactionHash } = artifact.networks['11155111'];

// solc appends CBOR metadata (incl. a hash of the source metadata) to the bytecode; compare without it.
const stripMetadata = (hex) => {
  const h = hex.toLowerCase().replace(/^0x/, '');
  const len = parseInt(h.slice(-4), 16);
  return h.slice(0, h.length - 4 - len * 2);
};

(async () => {
  const web3 = new Web3(RPC);
  const out = { checkedAt: new Date().toISOString(), rpc: RPC, chainId: Number(await web3.eth.getChainId()), contract: address };

  const tx = await web3.eth.getTransactionReceipt(transactionHash);
  const block = await web3.eth.getBlock(tx.blockNumber);
  out.deployment = {
    txHash: transactionHash,
    block: Number(tx.blockNumber),
    blockTimeUTC: new Date(Number(block.timestamp) * 1000).toISOString(),
    deployer: tx.from,
    createdContract: tx.contractAddress,
    status: tx.status ? 'success' : 'failed',
  };

  const code = await web3.eth.getCode(address);
  out.bytecode = {
    onChainBytes: (code.length - 2) / 2,
    matchesRepoArtifactExactly: code.toLowerCase() === artifact.deployedBytecode.toLowerCase(),
    matchesRepoArtifactIgnoringMetadata: stripMetadata(code) === stripMetadata(artifact.deployedBytecode),
  };

  const c = new web3.eth.Contract(artifact.abi, address);
  out.getTotalReportedDevices = (await c.methods.getTotalReportedDevices().call()).toString();
  out.getReportedImeis = await c.methods.getReportedImeis().call();

  // Optional event history. Free public RPCs cap or prune eth_getLogs, so this only runs when
  // SEPOLIA_LOGS_RPC points at an archive endpoint; otherwise see the Etherscan "Events" tab.
  const LOGS_RPC = process.env.SEPOLIA_LOGS_RPC;
  const CHUNK = Number(process.env.SEPOLIA_LOGS_CHUNK || 50000);
  if (!LOGS_RPC) {
    out.events = 'skipped (set SEPOLIA_LOGS_RPC to an archive RPC to scan DeviceReported/DeviceDelisted logs)';
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  const logsWeb3 = new Web3(LOGS_RPC);
  const lc = new logsWeb3.eth.Contract(artifact.abi, address);
  try {
    const latest = Number(await logsWeb3.eth.getBlockNumber());
    const events = [];
    for (let from = Number(tx.blockNumber); from <= latest; from += CHUNK) {
      const to = Math.min(from + CHUNK - 1, latest);
      events.push(...(await lc.getPastEvents('allEvents', { fromBlock: from, toBlock: to })));
    }
    const list = [];
    for (const e of events) {
      const b = await logsWeb3.eth.getBlock(e.blockNumber);
      list.push({
        event: e.event,
        imei: e.returnValues.imei,
        from: e.returnValues.reporter,
        blockTimeUTC: new Date(Number(b.timestamp) * 1000).toISOString(),
        tx: e.transactionHash,
      });
    }
    out.events = { rpc: LOGS_RPC, scannedToBlock: latest, count: list.length, list };
  } catch (e) {
    out.events = { error: 'RPC refused the log query: ' + e.message.slice(0, 160) };
  }

  console.log(JSON.stringify(out, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
