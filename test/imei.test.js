const IMEI = artifacts.require("IMEI");

// Valid 15-digit IMEIs (Luhn check digit correct)
const A = "490154203237518";
const B = "356938035643809";
const C = "352099001761481";

async function expectRevert(promise, reason) {
  try {
    await promise;
  } catch (err) {
    if (reason) assert.include(err.message, reason, "wrong revert reason");
    return;
  }
  assert.fail("expected the transaction to revert");
}

contract("IMEI", (accounts) => {
  const [alice, bob] = accounts;
  let imei;

  beforeEach(async () => {
    imei = await IMEI.new();
  });

  describe("reportLostDevice", () => {
    it("stores a valid IMEI and emits DeviceReported", async () => {
      const tx = await imei.reportLostDevice(A, { from: alice });
      const ev = tx.logs.find((l) => l.event === "DeviceReported");
      assert.ok(ev, "DeviceReported not emitted");
      assert.equal(ev.args.imei, A);
      assert.equal(ev.args.reporter, alice);
      assert.equal(await imei.deviceExists(A), true);
    });

    it("rejects an IMEI that is not 15 characters", async () => {
      await expectRevert(imei.reportLostDevice("49015420323751", { from: alice }), "Invalid IMEI number");
      await expectRevert(imei.reportLostDevice("4901542032375180", { from: alice }), "Invalid IMEI number");
    });

    it("rejects an IMEI with a bad Luhn check digit", async () => {
      await expectRevert(imei.reportLostDevice("490154203237519", { from: alice }), "Invalid IMEI number");
    });

    it("rejects a duplicate report", async () => {
      await imei.reportLostDevice(A, { from: alice });
      await expectRevert(imei.reportLostDevice(A, { from: bob }), "IMEI already reported");
    });

    it("known gap: accepts a non-digit character above '9' if the Luhn sum still works out", async () => {
      // 'H' (ASCII 72) is read as digit 24, same as 4 mod 10, so this passes on-chain.
      // The frontend rejects it (parseInt -> NaN) before any transaction is sent.
      await imei.reportLostDevice("H90154203237518", { from: alice });
      assert.equal(await imei.deviceExists("H90154203237518"), true);
    });
  });

  describe("lookup", () => {
    it("getLostDevice returns imei, reporter and block timestamp", async () => {
      const tx = await imei.reportLostDevice(A, { from: bob });
      const block = await web3.eth.getBlock(tx.receipt.blockNumber);
      const res = await imei.getLostDevice(A);
      assert.equal(res[0], A);
      assert.equal(res[1], bob);
      assert.equal(res[2].toString(), block.timestamp.toString());
    });

    it("getLostDevice reverts for an IMEI that was never reported", async () => {
      await expectRevert(imei.getLostDevice(B), "IMEI not reported");
    });

    it("deviceExists is false for an unknown IMEI", async () => {
      assert.equal(await imei.deviceExists(B), false);
    });
  });

  describe("delistDevice", () => {
    it("removes the device, emits DeviceDelisted, and swap-and-pops the array", async () => {
      await imei.reportLostDevice(A, { from: alice });
      await imei.reportLostDevice(B, { from: alice });
      await imei.reportLostDevice(C, { from: alice });

      const tx = await imei.delistDevice(A, { from: alice });
      const ev = tx.logs.find((l) => l.event === "DeviceDelisted");
      assert.ok(ev, "DeviceDelisted not emitted");
      assert.equal(ev.args.imei, A);

      assert.equal(await imei.deviceExists(A), false);
      // last element (C) was moved into A's slot
      assert.deepEqual(await imei.getReportedImeis(), [C, B]);
      await expectRevert(imei.getLostDevice(A), "IMEI not reported");
    });

    it("reverts when delisting an IMEI that does not exist", async () => {
      await expectRevert(imei.delistDevice(A, { from: alice }), "does not exist");
    });

    it("allows the same IMEI to be reported again after delisting", async () => {
      await imei.reportLostDevice(A, { from: alice });
      await imei.delistDevice(A, { from: alice });
      await imei.reportLostDevice(A, { from: bob });
      const res = await imei.getLostDevice(A);
      assert.equal(res[1], bob);
    });

    it("no access control: any address can delist another address's report", async () => {
      await imei.reportLostDevice(A, { from: alice });
      await imei.delistDevice(A, { from: bob });
      assert.equal(await imei.deviceExists(A), false);
    });
  });

  describe("counting", () => {
    it("getTotalReportedDevices and getReportedImeis track reports and delists", async () => {
      assert.equal((await imei.getTotalReportedDevices()).toNumber(), 0);
      await imei.reportLostDevice(A, { from: alice });
      await imei.reportLostDevice(B, { from: bob });
      assert.equal((await imei.getTotalReportedDevices()).toNumber(), 2);
      assert.deepEqual(await imei.getReportedImeis(), [A, B]);
      await imei.delistDevice(B, { from: alice });
      assert.equal((await imei.getTotalReportedDevices()).toNumber(), 1);
      assert.deepEqual(await imei.getReportedImeis(), [A]);
    });
  });
});
