// test/TrackerTest.js
// Run with: truffle test

const AntiCorruptionTracker = artifacts.require("AntiCorruptionTracker");
const { expect } = require("chai");

contract("AntiCorruptionTracker", (accounts) => {
  const admin      = accounts[0];   // deployer = admin
  const ngo        = accounts[1];   // NGO wallet receiving funds
  const donor1     = accounts[2];
  const donor2     = accounts[3];
  const stranger   = accounts[4];

  let tracker;

  beforeEach(async () => {
    tracker = await AntiCorruptionTracker.new({ from: admin });
  });

  // ── DEPLOYMENT ───────────────────────────────────────────
  describe("Deployment", () => {
    it("sets the deployer as admin", async () => {
      const contractAdmin = await tracker.admin();
      expect(contractAdmin.toLowerCase()).to.equal(admin.toLowerCase());
    });

    it("starts with zero campaigns and zero donations", async () => {
      const cCount = await tracker.getCampaignCount();
      const dCount = await tracker.getDonationCount();
      expect(cCount.toNumber()).to.equal(0);
      expect(dCount.toNumber()).to.equal(0);
    });
  });

  // ── CREATE CAMPAIGN ──────────────────────────────────────
  describe("createCampaign()", () => {
    it("admin can create a campaign", async () => {
      await tracker.createCampaign(
        "Turkey Earthquake Relief",
        ngo,
        web3.utils.toWei("10", "ether"),
        { from: admin }
      );
      const count = await tracker.getCampaignCount();
      expect(count.toNumber()).to.equal(1);
    });

    it("campaign is stored with correct data", async () => {
      await tracker.createCampaign("Flood Relief", ngo, web3.utils.toWei("5", "ether"), { from: admin });
      const c = await tracker.campaigns(0);
      expect(c.name).to.equal("Flood Relief");
      expect(c.ngo.toLowerCase()).to.equal(ngo.toLowerCase());
      expect(c.verified).to.be.false;
      expect(c.fundsReleased).to.be.false;
    });

    it("non-admin CANNOT create a campaign", async () => {
      try {
        await tracker.createCampaign("Fake", ngo, web3.utils.toWei("1", "ether"), { from: stranger });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("Only admin allowed");
      }
    });

    it("emits CampaignCreated event", async () => {
      const tx = await tracker.createCampaign("Relief", ngo, web3.utils.toWei("1", "ether"), { from: admin });
      const event = tx.logs.find(l => l.event === "CampaignCreated");
      expect(event).to.exist;
      expect(event.args.name).to.equal("Relief");
    });
  });

  // ── DONATE ───────────────────────────────────────────────
  describe("donate()", () => {
    beforeEach(async () => {
      await tracker.createCampaign("Flood Relief", ngo, web3.utils.toWei("5", "ether"), { from: admin });
    });

    it("donor can donate ETH to a campaign", async () => {
      await tracker.donate(0, { from: donor1, value: web3.utils.toWei("1", "ether") });
      const c = await tracker.campaigns(0);
      expect(c.totalDonated.toString()).to.equal(web3.utils.toWei("1", "ether"));
    });

    it("donation is stored in donations array", async () => {
      await tracker.donate(0, { from: donor1, value: web3.utils.toWei("0.5", "ether") });
      const d = await tracker.donations(0);
      expect(d.donor.toLowerCase()).to.equal(donor1.toLowerCase());
      expect(d.refunded).to.be.false;
    });

    it("multiple donations accumulate correctly", async () => {
      await tracker.donate(0, { from: donor1, value: web3.utils.toWei("1", "ether") });
      await tracker.donate(0, { from: donor2, value: web3.utils.toWei("2", "ether") });
      const c = await tracker.campaigns(0);
      expect(c.totalDonated.toString()).to.equal(web3.utils.toWei("3", "ether"));
    });

    it("REJECTS zero-value donation", async () => {
      try {
        await tracker.donate(0, { from: donor1, value: 0 });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("Send ETH to donate");
      }
    });

    it("REJECTS donation to released campaign", async () => {
      await tracker.donate(0, { from: donor1, value: web3.utils.toWei("1", "ether") });
      await tracker.verifyCampaign(0, { from: admin });
      await tracker.releaseFunds(0, { from: admin });
      try {
        await tracker.donate(0, { from: donor2, value: web3.utils.toWei("1", "ether") });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("Campaign closed");
      }
    });

    it("REJECTS donation to invalid campaign ID", async () => {
      try {
        await tracker.donate(99, { from: donor1, value: web3.utils.toWei("1", "ether") });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("Invalid campaign");
      }
    });
  });

  // ── VERIFY CAMPAIGN ──────────────────────────────────────
  describe("verifyCampaign()", () => {
    beforeEach(async () => {
      await tracker.createCampaign("Relief", ngo, web3.utils.toWei("5", "ether"), { from: admin });
    });

    it("admin can verify a campaign", async () => {
      await tracker.verifyCampaign(0, { from: admin });
      const c = await tracker.campaigns(0);
      expect(c.verified).to.be.true;
    });

    it("non-admin CANNOT verify", async () => {
      try {
        await tracker.verifyCampaign(0, { from: stranger });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("Only admin allowed");
      }
    });
  });

  // ── RELEASE FUNDS ────────────────────────────────────────
  describe("releaseFunds()", () => {
    beforeEach(async () => {
      await tracker.createCampaign("Earthquake Relief", ngo, web3.utils.toWei("5", "ether"), { from: admin });
      await tracker.donate(0, { from: donor1, value: web3.utils.toWei("2", "ether") });
    });

    it("releases funds to NGO after verification", async () => {
      const before = BigInt(await web3.eth.getBalance(ngo));
      await tracker.verifyCampaign(0, { from: admin });
      await tracker.releaseFunds(0, { from: admin });
      const after = BigInt(await web3.eth.getBalance(ngo));
      expect(after - before).to.equal(BigInt(web3.utils.toWei("2", "ether")));
    });

    it("marks campaign as fundsReleased", async () => {
      await tracker.verifyCampaign(0, { from: admin });
      await tracker.releaseFunds(0, { from: admin });
      const c = await tracker.campaigns(0);
      expect(c.fundsReleased).to.be.true;
    });

    it("REJECTS release if campaign not verified", async () => {
      try {
        await tracker.releaseFunds(0, { from: admin });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("not verified");
      }
    });

    it("REJECTS double release", async () => {
      await tracker.verifyCampaign(0, { from: admin });
      await tracker.releaseFunds(0, { from: admin });
      try {
        await tracker.releaseFunds(0, { from: admin });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("already released");
      }
    });

    it("non-admin CANNOT release funds", async () => {
      await tracker.verifyCampaign(0, { from: admin });
      try {
        await tracker.releaseFunds(0, { from: stranger });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("Only admin allowed");
      }
    });
  });

  // ── REFUND ───────────────────────────────────────────────
  describe("refund()", () => {
    beforeEach(async () => {
      await tracker.createCampaign("Relief", ngo, web3.utils.toWei("5", "ether"), { from: admin });
      await tracker.donate(0, { from: donor1, value: web3.utils.toWei("1", "ether") });
    });

    it("donor gets refund on unverified campaign", async () => {
      const before = BigInt(await web3.eth.getBalance(donor1));
      const tx = await tracker.refund(0, { from: donor1 });
      const gasUsed = BigInt(tx.receipt.gasUsed);
      const after = BigInt(await web3.eth.getBalance(donor1));
      // Balance should be higher after refund (minus small gas cost)
      expect(after + gasUsed * BigInt(20e9)).to.be.above(before);
    });

    it("REJECTS refund after campaign is verified", async () => {
      await tracker.verifyCampaign(0, { from: admin });
      try {
        await tracker.refund(0, { from: donor1 });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("verified");
      }
    });

    it("REJECTS double refund", async () => {
      await tracker.refund(0, { from: donor1 });
      try {
        await tracker.refund(0, { from: donor1 });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("Already refunded");
      }
    });

    it("REJECTS refund from wrong wallet", async () => {
      try {
        await tracker.refund(0, { from: stranger });
        expect.fail("Should have reverted");
      } catch (err) {
        expect(err.message).to.include("Not your donation");
      }
    });
  });

  // ── PUBLIC AUDIT ─────────────────────────────────────────
  describe("Public Audit", () => {
    it("anyone can read campaign data", async () => {
      await tracker.createCampaign("Relief", ngo, web3.utils.toWei("1", "ether"), { from: admin });
      const c = await tracker.campaigns(0, { from: stranger });
      expect(c.name).to.equal("Relief");
    });

    it("getDonationsForCampaign returns all donors", async () => {
      await tracker.createCampaign("Relief", ngo, web3.utils.toWei("5", "ether"), { from: admin });
      await tracker.donate(0, { from: donor1, value: web3.utils.toWei("1", "ether") });
      await tracker.donate(0, { from: donor2, value: web3.utils.toWei("2", "ether") });
      const result = await tracker.getDonationsForCampaign(0, { from: stranger });
      expect(result.donors.length).to.equal(2);
    });
  });
});
