// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

/// @title VoteDao with Quadratic Voting
/// @notice Each address has 100 credits on each proposal. Holding n votes there costs n² credits in all,
///         however many calls they were cast in.
contract VoteDao {
    struct Proposal {
        string description;
        uint256 deadline;           // timestamp when voting ends
        uint256 votesFor;
        uint256 votesAgainst;
        bool executed;
        mapping(address => uint256) votesCast; // for and against together; credits used = votesCast²
    }

    uint256 public proposalCount;
    mapping(uint256 => Proposal) private proposals;
    uint256 public constant CREDIT_BUDGET = 100; // credits per address per proposal
    uint256 public constant MIN_DURATION = 1 hours;
    uint256 public constant MAX_DURATION = 365 days;
    uint256 public votingDuration = 3 days;      // for proposals created from now on
    address public immutable owner;              // may change votingDuration, nothing else

    /// @notice Emitted when a new proposal is created
    event ProposalCreated(uint256 indexed id, string description, uint256 deadline);

    /// @notice Emitted when someone votes
    event Voted(
        uint256 indexed proposalId,
        address indexed voter,
        bool support,
        uint256 votes,
        uint256 cost
    );

    /// @notice Emitted when a proposal is executed
    event ProposalExecuted(uint256 indexed id, bool passed);

    /// @notice Emitted when the owner changes the voting period
    event VotingDurationChanged(uint256 duration);

    constructor() {
        owner = msg.sender;
    }

    modifier validProposal(uint256 _id) {
        require(_id > 0 && _id <= proposalCount, "Invalid proposal ID");
        _;
    }

    /// @notice Create a new proposal
    /// @param _description Human-readable proposal text
    function createProposal(string calldata _description) external {
        proposalCount++;
        Proposal storage p = proposals[proposalCount];
        p.description = _description;
        p.deadline = block.timestamp + votingDuration;

        emit ProposalCreated(proposalCount, _description, p.deadline);
    }

    /// @notice Vote on a proposal using quadratic voting
    /// @param _proposalId ID of the proposal
    /// @param _support True = support, False = against
    /// @param _votes Number of votes to add to the ones you have already cast here (0 < _votes)
    function vote(
        uint256 _proposalId,
        bool _support,
        uint256 _votes
    ) external validProposal(_proposalId) {
        Proposal storage p = proposals[_proposalId];
        require(block.timestamp <= p.deadline, "Voting period over");
        require(_votes > 0, "Must cast at least one vote");

        // Charge on the running total: the square of the new total, less what was paid before.
        // Charging _votes² by itself would let 100 calls of one vote buy 100 votes.
        uint256 before = p.votesCast[msg.sender];
        uint256 total = before + _votes;
        require(total * total <= CREDIT_BUDGET, "Exceeds credit budget");
        uint256 cost = total * total - before * before;

        p.votesCast[msg.sender] = total;

        if (_support) {
            p.votesFor += _votes;
        } else {
            p.votesAgainst += _votes;
        }

        emit Voted(_proposalId, msg.sender, _support, _votes, cost);
    }

    /// @notice Declare the result once voting is over. A tie does not pass.
    /// @param _proposalId ID of the proposal
    function executeProposal(uint256 _proposalId) external validProposal(_proposalId) {
        Proposal storage p = proposals[_proposalId];
        require(block.timestamp > p.deadline, "Voting still open");
        require(!p.executed, "Already executed");

        p.executed = true;
        bool passed = p.votesFor > p.votesAgainst;

        // (Optional) Here you could hook in treasury transfers, state changes, etc.

        emit ProposalExecuted(_proposalId, passed);
    }

    /// @notice View a proposal. creditsUsed is what the caller has spent on it.
    function getProposal(uint256 _proposalId)
        external
        view
        validProposal(_proposalId)
        returns (
            string memory description,
            uint256 deadline,
            uint256 votesFor,
            uint256 votesAgainst,
            bool executed,
            uint256 creditsUsed
        )
    {
        Proposal storage p = proposals[_proposalId];
        description = p.description;
        deadline = p.deadline;
        votesFor = p.votesFor;
        votesAgainst = p.votesAgainst;
        executed = p.executed;
        creditsUsed = p.votesCast[msg.sender] * p.votesCast[msg.sender];
    }

    /// @notice Change the voting period, in seconds, for proposals created from now on
    function setVotingDuration(uint256 _seconds) external {
        require(msg.sender == owner, "Only the owner");
        require(_seconds >= MIN_DURATION && _seconds <= MAX_DURATION, "Duration out of range");
        votingDuration = _seconds;
        emit VotingDurationChanged(_seconds);
    }
}
