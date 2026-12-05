// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IStudentIdentity {
    function isVerified(address student) external view returns (bool);
}

/// @title FundMeUp
/// @author Team Slackly
/// @notice Milestone escrow for student scholarships.
///
///   Donors fund a scholarship. The money sits in this contract. Each milestone the
///   student hits (fees paid, semester passed...) is proven off-chain, checked by a
///   verifier, and only then is that milestone's share unlocked to the student.
///
///   - Milestone weights are set up front in basis points and must sum to 100%.
///   - 10% of every unlocked share is held back as a completion bonus, paid when the
///     last milestone is approved.
///   - If the scholarship is cancelled (fraud, student drops out, or the deadline
///     passes), everything not yet unlocked, including the held-back bonus, goes back
///     to donors pro rata.
///
/// @dev Accounting is derived, not pushed: `unlocked = raised * approvedBps / 10000`
///      (minus the bonus while active). Both inputs only grow, so `unlocked` is monotonic
///      and the student's claimable amount can never go negative. Payouts are pull-based
///      (`withdraw`, `refund`). Admin pause stops new money coming in, never money going out.
contract FundMeUp is AccessControl, Pausable, ReentrancyGuard {
    // ------------------------------------------------------------------ constants

    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    uint16 public constant BPS = 10_000;
    uint16 public constant COMPLETION_BONUS_BPS = 1000; // 10%
    uint8 public constant MAX_MILESTONES = 12;
    uint40 public constant MAX_DURATION = 730 days;
    /// @notice After the deadline, verifiers get this long to review proofs submitted in time.
    uint40 public constant REVIEW_GRACE = 7 days;

    // reads better in the ABI
    // forge-lint: disable-next-line(screaming-snake-case-immutable)
    IStudentIdentity public immutable identity;

    // ------------------------------------------------------------------ types

    enum Status {
        None,
        Active,
        Completed,
        Cancelled
    }

    enum MilestoneState {
        Pending,
        Submitted,
        Approved,
        Rejected
    }

    struct Scholarship {
        // slot 0
        address student;
        uint40 deadline;
        uint8 milestoneCount;
        uint8 currentMilestone;
        Status status;
        uint16 approvedBps;
        // slot 1
        uint128 goal;
        uint128 raised;
        // slot 2
        uint128 withdrawn; // paid out to the student
        uint128 refunded; // paid back to donors
        // slot 3+
        string metadataURI; // ipfs://... story, institution, photo
    }

    struct Milestone {
        uint16 bps;
        MilestoneState state;
        uint8 riskScore; // AI risk score 0-100, recorded by the verifier
        uint40 submittedAt;
        uint40 decidedAt;
        string proofURI; // ipfs://... receipt / marksheet
    }

    // ------------------------------------------------------------------ storage

    uint256 public scholarshipCount;
    mapping(uint256 id => Scholarship) private _scholarships;
    mapping(uint256 id => mapping(uint256 index => Milestone)) private _milestones;
    mapping(uint256 id => mapping(address donor => uint256)) public contributionOf;
    mapping(uint256 id => mapping(address donor => bool)) public refundClaimed;
    mapping(uint256 id => uint256) public donorCount;

    // ------------------------------------------------------------------ events

    event ScholarshipCreated(
        uint256 indexed id,
        address indexed student,
        uint128 goal,
        uint40 deadline,
        uint16[] milestoneBps,
        string metadataURI
    );
    event Funded(uint256 indexed id, address indexed donor, uint256 amount, uint128 raised);
    event ProofSubmitted(uint256 indexed id, uint8 indexed milestone, string proofURI);
    event MilestoneApproved(
        uint256 indexed id, uint8 indexed milestone, uint8 riskScore, address verifier
    );
    event MilestoneRejected(
        uint256 indexed id, uint8 indexed milestone, string reason, address verifier
    );
    event ScholarshipCompleted(uint256 indexed id);
    event ScholarshipCancelled(uint256 indexed id, address by, string reason);
    event Withdrawn(uint256 indexed id, address indexed student, uint256 amount);
    event Refunded(uint256 indexed id, address indexed donor, uint256 amount);

    // ------------------------------------------------------------------ errors

    error NotVerifiedStudent();
    error InvalidGoal();
    error InvalidDeadline();
    error InvalidMilestones();
    error NotActive();
    error NotCancelled();
    error NotStudent();
    error Unauthorized();
    error DeadlinePassed();
    error ReviewWindowClosed();
    error NotExpired();
    error ZeroAmount();
    error ExceedsGoal(uint256 remaining);
    error WrongMilestoneState(MilestoneState state);
    error InvalidScore();
    error NothingToClaim();
    error TransferFailed();
    error UnknownScholarship();

    // ------------------------------------------------------------------ setup

    constructor(address admin, IStudentIdentity identity_) {
        identity = identity_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(VERIFIER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
    }

    // ------------------------------------------------------------------ student

    /// @notice Open a scholarship. Only students holding an active StudentIdentity can.
    /// @param milestoneBps weight of each milestone in basis points; must sum to 10000.
    function createScholarship(
        uint128 goal,
        uint40 deadline,
        uint16[] calldata milestoneBps,
        string calldata metadataURI
    ) external whenNotPaused returns (uint256 id) {
        if (!identity.isVerified(msg.sender)) {
            revert NotVerifiedStudent();
        }
        if (goal == 0) revert InvalidGoal();
        if (deadline <= block.timestamp || deadline > block.timestamp + MAX_DURATION) {
            revert InvalidDeadline();
        }
        uint256 n = milestoneBps.length;
        if (n == 0 || n > MAX_MILESTONES) revert InvalidMilestones();

        id = ++scholarshipCount;
        uint256 sum;
        for (uint256 i; i < n; ++i) {
            uint16 w = milestoneBps[i];
            if (w == 0) revert InvalidMilestones();
            sum += w;
            _milestones[id][i].bps = w;
        }
        if (sum != BPS) revert InvalidMilestones();

        Scholarship storage s = _scholarships[id];
        s.student = msg.sender;
        s.deadline = deadline;
        // n <= MAX_MILESTONES (12)
        // forge-lint: disable-next-line(unsafe-typecast)
        s.milestoneCount = uint8(n);
        s.status = Status.Active;
        s.goal = goal;
        s.metadataURI = metadataURI;

        emit ScholarshipCreated(id, msg.sender, goal, deadline, milestoneBps, metadataURI);
    }

    /// @notice Submit (or resubmit after rejection) proof for the current milestone.
    function submitProof(uint256 id, string calldata proofURI) external whenNotPaused {
        Scholarship storage s = _active(id);
        if (msg.sender != s.student) revert NotStudent();
        if (block.timestamp > s.deadline) revert DeadlinePassed();

        uint8 idx = s.currentMilestone;
        Milestone storage m = _milestones[id][idx];
        if (m.state != MilestoneState.Pending && m.state != MilestoneState.Rejected) {
            revert WrongMilestoneState(m.state);
        }
        m.state = MilestoneState.Submitted;
        m.submittedAt = uint40(block.timestamp);
        m.proofURI = proofURI;

        emit ProofSubmitted(id, idx, proofURI);
    }

    /// @notice Pull everything currently unlocked for the student.
    function withdraw(uint256 id) external nonReentrant {
        Scholarship storage s = _scholarships[id];
        if (msg.sender != s.student) revert NotStudent();
        uint256 amount = claimable(id);
        if (amount == 0) revert NothingToClaim();

        // amount <= raised, which is uint128
        // forge-lint: disable-next-line(unsafe-typecast)
        s.withdrawn += uint128(amount);
        emit Withdrawn(id, msg.sender, amount);
        _send(msg.sender, amount);
    }

    // ------------------------------------------------------------------ donor

    function fund(uint256 id) external payable whenNotPaused {
        Scholarship storage s = _active(id);
        if (block.timestamp > s.deadline) revert DeadlinePassed();
        if (msg.value == 0) revert ZeroAmount();
        uint256 remaining = s.goal - s.raised;
        if (msg.value > remaining) revert ExceedsGoal(remaining);

        // msg.value <= goal - raised, fits uint128
        // forge-lint: disable-next-line(unsafe-typecast)
        s.raised += uint128(msg.value);
        if (contributionOf[id][msg.sender] == 0) ++donorCount[id];
        contributionOf[id][msg.sender] += msg.value;

        emit Funded(id, msg.sender, msg.value, s.raised);
    }

    /// @notice After cancellation, claim your share of everything not unlocked to the student.
    function refund(uint256 id) external nonReentrant {
        Scholarship storage s = _scholarships[id];
        if (s.status != Status.Cancelled) revert NotCancelled();
        uint256 amount = refundableOf(id, msg.sender);
        if (amount == 0) revert NothingToClaim();

        refundClaimed[id][msg.sender] = true;
        // amount <= raised, which is uint128
        // forge-lint: disable-next-line(unsafe-typecast)
        s.refunded += uint128(amount);
        emit Refunded(id, msg.sender, amount);
        _send(msg.sender, amount);
    }

    // ------------------------------------------------------------------ verifier

    /// @param riskScore the AI pipeline's fraud-risk score for the proof (0 = clean).
    function approveMilestone(uint256 id, uint8 riskScore) external onlyRole(VERIFIER_ROLE) {
        if (riskScore > 100) revert InvalidScore();
        Scholarship storage s = _active(id);
        if (block.timestamp > uint256(s.deadline) + REVIEW_GRACE) revert ReviewWindowClosed();

        uint8 idx = s.currentMilestone;
        Milestone storage m = _milestones[id][idx];
        if (m.state != MilestoneState.Submitted) revert WrongMilestoneState(m.state);

        m.state = MilestoneState.Approved;
        m.riskScore = riskScore;
        m.decidedAt = uint40(block.timestamp);
        s.approvedBps += m.bps;
        emit MilestoneApproved(id, idx, riskScore, msg.sender);

        if (++s.currentMilestone == s.milestoneCount) {
            s.status = Status.Completed;
            emit ScholarshipCompleted(id);
        }
    }

    function rejectMilestone(uint256 id, string calldata reason) external onlyRole(VERIFIER_ROLE) {
        Scholarship storage s = _active(id);
        uint8 idx = s.currentMilestone;
        Milestone storage m = _milestones[id][idx];
        if (m.state != MilestoneState.Submitted) revert WrongMilestoneState(m.state);

        m.state = MilestoneState.Rejected;
        m.decidedAt = uint40(block.timestamp);
        emit MilestoneRejected(id, idx, reason, msg.sender);
    }

    // ------------------------------------------------------------------ cancellation

    /// @notice The student (dropping out) or a verifier (fraud) can cancel.
    function cancel(uint256 id, string calldata reason) external {
        Scholarship storage s = _active(id);
        if (msg.sender != s.student && !hasRole(VERIFIER_ROLE, msg.sender)) revert Unauthorized();
        _cancel(id, s, reason);
    }

    /// @notice Anyone can cancel once the deadline and review window have passed.
    ///         Donors never depend on an admin to get their money back.
    function cancelExpired(uint256 id) external {
        Scholarship storage s = _active(id);
        if (block.timestamp <= uint256(s.deadline) + REVIEW_GRACE) revert NotExpired();
        _cancel(id, s, "expired");
    }

    // ------------------------------------------------------------------ admin

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    // ------------------------------------------------------------------ views

    /// @notice Total amount the student is entitled to so far (withdrawn or not).
    function unlocked(uint256 id) public view returns (uint256) {
        Scholarship storage s = _scholarships[id];
        if (s.status == Status.Completed) return s.raised;
        uint256 entitled = uint256(s.raised) * s.approvedBps / BPS;
        return entitled - entitled * COMPLETION_BONUS_BPS / BPS;
    }

    function claimable(uint256 id) public view returns (uint256) {
        return unlocked(id) - _scholarships[id].withdrawn;
    }

    /// @notice What `donor` would receive from `refund` (0 unless cancelled).
    function refundableOf(uint256 id, address donor) public view returns (uint256) {
        Scholarship storage s = _scholarships[id];
        if (s.status != Status.Cancelled || refundClaimed[id][donor] || s.raised == 0) return 0;
        uint256 pool = s.raised - unlocked(id);
        return contributionOf[id][donor] * pool / s.raised;
    }

    /// @notice Money this scholarship still holds in escrow.
    function escrowed(uint256 id) public view returns (uint256) {
        Scholarship storage s = _scholarships[id];
        return s.raised - s.withdrawn - s.refunded;
    }

    function getScholarship(uint256 id) external view returns (Scholarship memory) {
        if (_scholarships[id].status == Status.None) revert UnknownScholarship();
        return _scholarships[id];
    }

    function getMilestone(uint256 id, uint256 index) external view returns (Milestone memory) {
        return _milestones[id][index];
    }

    function getMilestones(uint256 id) external view returns (Milestone[] memory list) {
        uint256 n = _scholarships[id].milestoneCount;
        list = new Milestone[](n);
        for (uint256 i; i < n; ++i) {
            list[i] = _milestones[id][i];
        }
    }

    // ------------------------------------------------------------------ internal

    function _active(uint256 id) private view returns (Scholarship storage s) {
        s = _scholarships[id];
        if (s.status != Status.Active) revert NotActive();
    }

    function _cancel(uint256 id, Scholarship storage s, string memory reason) private {
        s.status = Status.Cancelled;
        emit ScholarshipCancelled(id, msg.sender, reason);
    }

    function _send(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
