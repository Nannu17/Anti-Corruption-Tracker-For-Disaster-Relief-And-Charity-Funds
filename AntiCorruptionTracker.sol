// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract AntiCorruptionTracker {

    // ── ADMIN ────────────────────────────────────────────────
    address public admin;

    constructor() {
        admin = msg.sender;
    }

    // ── STRUCTS ──────────────────────────────────────────────
    struct Campaign {
        uint id;
        string name;
        address payable ngo;       // NGO wallet that receives funds
        uint targetAmount;
        uint totalDonated;
        bool fundsReleased;
        bool verified;             // Admin must verify before funds can be released
    }

    struct Donation {
        address donor;
        uint amount;
        uint campaignId;
        bool refunded;
    }

    // ── STORAGE ──────────────────────────────────────────────
    Campaign[] public campaigns;
    Donation[] public donations;

    // ── EVENTS (immutable blockchain logs) ───────────────────
    event CampaignCreated(uint id, string name, address ngo);
    event Donated(address donor, uint amount, uint campaignId);
    event CampaignVerified(uint campaignId);
    event FundsReleased(uint campaignId);
    event Refunded(address donor, uint amount);

    // ── MODIFIERS ────────────────────────────────────────────
    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin allowed");
        _;
    }

    modifier validCampaign(uint _id) {
        require(_id < campaigns.length, "Invalid campaign");
        _;
    }

    // ── FUNCTIONS ────────────────────────────────────────────

    /**
     * @dev Admin creates a new relief campaign
     * @param _name         Campaign title (e.g. "Turkey Earthquake Relief")
     * @param _ngo          Wallet address of the receiving NGO
     * @param _targetAmount Fundraising goal in Wei
     */
    function createCampaign(
        string memory _name,
        address payable _ngo,
        uint _targetAmount
    ) public onlyAdmin {
        require(bytes(_name).length > 0, "Name required");
        require(_ngo != address(0),      "Invalid NGO address");
        require(_targetAmount > 0,       "Target must be > 0");

        campaigns.push(Campaign({
            id:            campaigns.length,
            name:          _name,
            ngo:           _ngo,
            targetAmount:  _targetAmount,
            totalDonated:  0,
            fundsReleased: false,
            verified:      false
        }));

        emit CampaignCreated(campaigns.length - 1, _name, _ngo);
    }

    /**
     * @dev Anyone can donate ETH to an open campaign
     * @param _campaignId  Index of the campaign in the campaigns array
     */
    function donate(uint _campaignId)
        public
        payable
        validCampaign(_campaignId)
    {
        require(msg.value > 0, "Send ETH to donate");

        Campaign storage campaign = campaigns[_campaignId];
        require(!campaign.fundsReleased, "Campaign closed");

        campaign.totalDonated += msg.value;

        donations.push(Donation({
            donor:      msg.sender,
            amount:     msg.value,
            campaignId: _campaignId,
            refunded:   false
        }));

        emit Donated(msg.sender, msg.value, _campaignId);
    }

    /**
     * @dev Admin verifies a campaign (required before funds can be released)
     */
    function verifyCampaign(uint _campaignId)
        public
        onlyAdmin
        validCampaign(_campaignId)
    {
        campaigns[_campaignId].verified = true;
        emit CampaignVerified(_campaignId);
    }

    /**
     * @dev Admin releases all collected funds to the NGO wallet
     *      Requires: campaign verified + funds not already released
     */
    function releaseFunds(uint _campaignId)
        public
        onlyAdmin
        validCampaign(_campaignId)
    {
        Campaign storage campaign = campaigns[_campaignId];

        require(campaign.verified,         "Campaign not verified yet");
        require(!campaign.fundsReleased,   "Funds already released");
        require(campaign.totalDonated > 0, "No funds to release");

        // Checks-Effects-Interactions: update state BEFORE transfer (reentrancy protection)
        campaign.fundsReleased = true;
        campaign.ngo.transfer(campaign.totalDonated);

        emit FundsReleased(_campaignId);
    }

    /**
     * @dev Donor can reclaim their donation IF campaign is not yet verified
     */
    function refund(uint _donationId) public {
        require(_donationId < donations.length, "Invalid donation");

        Donation storage donation = donations[_donationId];
        Campaign storage campaign = campaigns[donation.campaignId];

        require(msg.sender == donation.donor, "Not your donation");
        require(!donation.refunded,           "Already refunded");
        require(!campaign.verified,           "Campaign verified - no refunds");

        // State update before transfer (reentrancy protection)
        donation.refunded = true;
        payable(donation.donor).transfer(donation.amount);

        emit Refunded(donation.donor, donation.amount);
    }

    // ── VIEW FUNCTIONS ────────────────────────────────────────

    function getCampaignCount() public view returns (uint) {
        return campaigns.length;
    }

    function getDonationCount() public view returns (uint) {
        return donations.length;
    }

    function getContractBalance() public view returns (uint) {
        return address(this).balance;
    }

    /**
     * @dev Returns all donations for a specific campaign (public audit)
     */
    function getDonationsForCampaign(uint _campaignId)
        public
        view
        validCampaign(_campaignId)
        returns (
            address[] memory donors,
            uint[]    memory amounts,
            bool[]    memory refundeds
        )
    {
        uint count = 0;
        for (uint i = 0; i < donations.length; i++) {
            if (donations[i].campaignId == _campaignId) count++;
        }

        donors    = new address[](count);
        amounts   = new uint[](count);
        refundeds = new bool[](count);

        uint idx = 0;
        for (uint i = 0; i < donations.length; i++) {
            if (donations[i].campaignId == _campaignId) {
                donors[idx]    = donations[i].donor;
                amounts[idx]   = donations[i].amount;
                refundeds[idx] = donations[i].refunded;
                idx++;
            }
        }
    }
}
