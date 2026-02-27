// 2_deploy_tracker.js
// Deploys the AntiCorruptionTracker contract to the network
// Run with: truffle migrate --reset

const AntiCorruptionTracker = artifacts.require("AntiCorruptionTracker");

module.exports = function(deployer) {
  deployer.deploy(AntiCorruptionTracker);
};
