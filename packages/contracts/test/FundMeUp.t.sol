// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {FundMeUp} from "../src/FundMeUp.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

contract FundMeUpTest is Base {
    // ---------------------------------------------------------------- create

    function test_create_requiresVerifiedIdentity() public {
        vm.prank(alice);
        vm.expectRevert(FundMeUp.NotVerifiedStudent.selector);
        fmu.createScholarship(GOAL, uint40(block.timestamp + 1 days), _bps(5000, 3000, 2000), "");
    }

    function test_create_revokedStudentCannotCreate() public {
        vm.prank(verifier);
        id_.revoke(student);
        vm.prank(student);
        vm.expectRevert(FundMeUp.NotVerifiedStudent.selector);
        fmu.createScholarship(GOAL, uint40(block.timestamp + 1 days), _bps(5000, 3000, 2000), "");
    }

    function test_create_milestonesMustSumTo100Percent() public {
        vm.startPrank(student);
        vm.expectRevert(FundMeUp.InvalidMilestones.selector);
        fmu.createScholarship(GOAL, uint40(block.timestamp + 1 days), _bps(5000, 3000, 1999), "");
        vm.expectRevert(FundMeUp.InvalidMilestones.selector);
        fmu.createScholarship(GOAL, uint40(block.timestamp + 1 days), _bps(5000, 5000, 0), "");
        vm.expectRevert(FundMeUp.InvalidMilestones.selector);
        fmu.createScholarship(GOAL, uint40(block.timestamp + 1 days), new uint16[](0), "");
        vm.stopPrank();
    }

    function test_create_deadlineBounds() public {
        vm.startPrank(student);
        vm.expectRevert(FundMeUp.InvalidDeadline.selector);
        fmu.createScholarship(GOAL, uint40(block.timestamp), _bps(5000, 3000, 2000), "");
        vm.expectRevert(FundMeUp.InvalidDeadline.selector);
        fmu.createScholarship(GOAL, uint40(block.timestamp + 731 days), _bps(5000, 3000, 2000), "");
        vm.stopPrank();
    }

    function test_create_storesState() public {
        uint256 sid = _create();
        FundMeUp.Scholarship memory s = fmu.getScholarship(sid);
        assertEq(s.student, student);
        assertEq(s.goal, GOAL);
        assertEq(s.milestoneCount, 3);
        assertEq(uint8(s.status), uint8(FundMeUp.Status.Active));
        assertEq(fmu.getMilestones(sid)[1].bps, 3000);
    }

    // ---------------------------------------------------------------- fund

    function test_fund_tracksDonors() public {
        uint256 sid = _create();
        _fund(sid, alice, 1 ether);
        _fund(sid, alice, 2 ether);
        _fund(sid, bob, 1 ether);
        assertEq(fmu.contributionOf(sid, alice), 3 ether);
        assertEq(fmu.donorCount(sid), 2);
        assertEq(fmu.getScholarship(sid).raised, 4 ether);
        assertEq(address(fmu).balance, 4 ether);
    }

    function test_fund_cannotExceedGoal() public {
        uint256 sid = _create();
        _fund(sid, alice, 9 ether);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(FundMeUp.ExceedsGoal.selector, 1 ether));
        fmu.fund{value: 2 ether}(sid);
    }

    function test_fund_rejectsAfterDeadline() public {
        uint256 sid = _create();
        vm.warp(block.timestamp + 181 days);
        vm.prank(alice);
        vm.expectRevert(FundMeUp.DeadlinePassed.selector);
        fmu.fund{value: 1 ether}(sid);
    }

    // ---------------------------------------------------------------- milestones

    function test_onlyStudentSubmitsProof() public {
        uint256 sid = _create();
        vm.prank(alice);
        vm.expectRevert(FundMeUp.NotStudent.selector);
        fmu.submitProof(sid, "ipfs://x");
    }

    function test_onlyVerifierApproves() public {
        uint256 sid = _create();
        vm.prank(student);
        fmu.submitProof(sid, "ipfs://x");
        bytes32 role = fmu.VERIFIER_ROLE();
        vm.prank(student);
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControl.AccessControlUnauthorizedAccount.selector, student, role
            )
        );
        fmu.approveMilestone(sid, 10);
    }

    function test_cannotApproveWithoutProof() public {
        uint256 sid = _create();
        vm.prank(verifier);
        vm.expectRevert(
            abi.encodeWithSelector(
                FundMeUp.WrongMilestoneState.selector, FundMeUp.MilestoneState.Pending
            )
        );
        fmu.approveMilestone(sid, 10);
    }

    function test_rejectThenResubmit() public {
        uint256 sid = _create();
        vm.prank(student);
        fmu.submitProof(sid, "ipfs://blurry");
        vm.prank(verifier);
        fmu.rejectMilestone(sid, "receipt unreadable");
        assertEq(uint8(fmu.getMilestone(sid, 0).state), uint8(FundMeUp.MilestoneState.Rejected));

        _pass(sid);
        assertEq(fmu.getScholarship(sid).currentMilestone, 1);
        assertEq(fmu.getMilestone(sid, 0).proofURI, "ipfs://proof");
    }

    // ---------------------------------------------------------------- payouts

    function test_unlocksShareMinusBonus() public {
        uint256 sid = _create();
        _fund(sid, alice, 10 ether);
        _pass(sid); // 50% -> 5 ETH entitled, 10% held back
        assertEq(fmu.claimable(sid), 4.5 ether);

        uint256 before = student.balance;
        vm.prank(student);
        fmu.withdraw(sid);
        assertEq(student.balance - before, 4.5 ether);
        assertEq(fmu.claimable(sid), 0);
    }

    function test_fullLifecycle_paysEverythingOnCompletion() public {
        uint256 sid = _create();
        _fund(sid, alice, 6 ether);
        _fund(sid, bob, 4 ether);
        _pass(sid);
        _pass(sid);
        _pass(sid);
        assertEq(uint8(fmu.getScholarship(sid).status), uint8(FundMeUp.Status.Completed));
        assertEq(fmu.claimable(sid), 10 ether);
        vm.prank(student);
        fmu.withdraw(sid);
        assertEq(student.balance, 10 ether);
        assertEq(address(fmu).balance, 0);
    }

    function test_lateDonationUnlocksApprovedShareImmediately() public {
        uint256 sid = _create();
        _fund(sid, alice, 2 ether);
        _pass(sid); // 50%
        assertEq(fmu.claimable(sid), 0.9 ether);
        _fund(sid, bob, 2 ether);
        assertEq(fmu.claimable(sid), 1.8 ether);
    }

    function test_withdraw_onlyStudent() public {
        uint256 sid = _create();
        _fund(sid, alice, 1 ether);
        _pass(sid);
        vm.prank(alice);
        vm.expectRevert(FundMeUp.NotStudent.selector);
        fmu.withdraw(sid);
    }

    // ---------------------------------------------------------------- cancel + refund

    function test_cancel_refundsUnlockedRemainderProRata() public {
        uint256 sid = _create();
        _fund(sid, alice, 6 ether);
        _fund(sid, bob, 4 ether);
        _pass(sid); // student unlocked 4.5 ETH; bonus 0.5 goes back to donors
        vm.prank(verifier);
        fmu.cancel(sid, "fraud");

        assertEq(fmu.refundableOf(sid, alice), 3.3 ether); // 60% of 5.5
        assertEq(fmu.refundableOf(sid, bob), 2.2 ether);

        vm.prank(alice);
        fmu.refund(sid);
        vm.prank(bob);
        fmu.refund(sid);
        vm.prank(student);
        fmu.withdraw(sid); // student keeps what was already earned
        assertEq(address(fmu).balance, 0);
        assertEq(alice.balance, 100 ether - 6 ether + 3.3 ether);
    }

    function test_refund_once() public {
        uint256 sid = _create();
        _fund(sid, alice, 1 ether);
        vm.prank(student);
        fmu.cancel(sid, "dropped out");
        vm.startPrank(alice);
        fmu.refund(sid);
        vm.expectRevert(FundMeUp.NothingToClaim.selector);
        fmu.refund(sid);
        vm.stopPrank();
    }

    /// regression: found by invariant_solvent (division by zero when nothing was raised)
    function test_refundableOf_zeroWhenNothingRaised() public {
        uint256 sid = _create();
        vm.prank(student);
        fmu.cancel(sid, "changed plans");
        assertEq(fmu.refundableOf(sid, alice), 0);
    }

    function test_cancel_unauthorized() public {
        uint256 sid = _create();
        vm.prank(alice);
        vm.expectRevert(FundMeUp.Unauthorized.selector);
        fmu.cancel(sid, "nope");
    }

    function test_cancelExpired_permissionlessAfterGrace() public {
        uint256 sid = _create();
        _fund(sid, alice, 1 ether);
        vm.warp(block.timestamp + 180 days + 7 days);
        vm.expectRevert(FundMeUp.NotExpired.selector);
        fmu.cancelExpired(sid);

        vm.warp(block.timestamp + 1);
        vm.prank(bob); // a stranger
        fmu.cancelExpired(sid);
        vm.prank(alice);
        fmu.refund(sid);
        assertEq(alice.balance, 100 ether);
    }

    function test_reviewGrace_allowsLateApprovalOfTimelyProof() public {
        uint256 sid = _create();
        vm.warp(block.timestamp + 180 days);
        vm.prank(student);
        fmu.submitProof(sid, "ipfs://on-time");
        vm.warp(block.timestamp + 6 days);
        vm.prank(verifier);
        fmu.approveMilestone(sid, 0);
    }

    // ---------------------------------------------------------------- pause

    function test_pause_blocksInflowsNotOutflows() public {
        uint256 sid = _create();
        _fund(sid, alice, 1 ether);
        vm.prank(student);
        fmu.cancel(sid, "x");

        vm.prank(admin);
        fmu.pause();

        vm.prank(bob);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        fmu.fund{value: 1 ether}(sid);

        vm.prank(alice);
        fmu.refund(sid); // still works
    }

    // ---------------------------------------------------------------- reentrancy

    function test_reentrantStudentCannotDoubleWithdraw() public {
        Reenterer evil = new Reenterer(fmu);
        vm.prank(verifier);
        id_.verify(address(evil), "X", "Y", 50);
        uint256 sid = evil.open();
        _fund(sid, alice, 1 ether);
        vm.prank(address(evil));
        fmu.submitProof(sid, "p");
        vm.prank(verifier);
        fmu.approveMilestone(sid, 0);

        vm.expectRevert(FundMeUp.TransferFailed.selector);
        evil.attack(sid);
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_unlockedNeverExceedsRaised(uint96 amount, uint8 passes) public {
        uint256 sid = _create();
        amount = uint96(bound(amount, 1, GOAL));
        vm.deal(alice, amount);
        _fund(sid, alice, amount);
        passes = uint8(bound(passes, 0, 3));
        for (uint256 i; i < passes; ++i) {
            _pass(sid);
        }
        assertLe(fmu.unlocked(sid), amount);
        if (passes == 3) assertEq(fmu.unlocked(sid), amount);
    }

    function testFuzz_refundsPlusPayoutsConserveFunds(
        uint96 a,
        uint96 b,
        uint8 passes,
        bool withdrawFirst
    ) public {
        uint256 sid = _create();
        a = uint96(bound(a, 1, GOAL / 2));
        b = uint96(bound(b, 1, GOAL / 2));
        _fund(sid, alice, a);
        _fund(sid, bob, b);
        passes = uint8(bound(passes, 0, 2));
        for (uint256 i; i < passes; ++i) {
            _pass(sid);
        }
        if (withdrawFirst && fmu.claimable(sid) > 0) {
            vm.prank(student);
            fmu.withdraw(sid);
        }
        vm.prank(verifier);
        fmu.cancel(sid, "fuzz");

        uint256 owedStudent = fmu.claimable(sid);
        uint256 ra = fmu.refundableOf(sid, alice);
        uint256 rb = fmu.refundableOf(sid, bob);
        assertLe(owedStudent + ra + rb, address(fmu).balance);
        // rounding dust is at most 1 wei per donor
        assertLe(address(fmu).balance - (owedStudent + ra + rb), 2);
    }
}

contract Reenterer {
    FundMeUp internal immutable fmu;
    uint256 internal target;

    constructor(FundMeUp f) {
        fmu = f;
    }

    function open() external returns (uint256) {
        uint16[] memory w = new uint16[](1);
        w[0] = 10_000;
        return fmu.createScholarship(1 ether, uint40(block.timestamp + 1 days), w, "");
    }

    function attack(uint256 sid) external {
        target = sid;
        fmu.withdraw(sid);
    }

    receive() external payable {
        fmu.withdraw(target); // reverts (nonReentrant) -> outer transfer fails
    }
}
