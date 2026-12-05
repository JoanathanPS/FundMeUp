// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FundMeUp} from "../../src/FundMeUp.sol";

/// @dev Drives FundMeUp through random but valid-ish sequences of actions and keeps
///      ghost totals of every wei that entered or left the contract.
contract Handler is Test {
    FundMeUp internal immutable fmu;
    address internal immutable verifier;
    address[] internal students;
    address[] internal donors;

    uint256[] public ids;
    uint256 public ghostDeposited;
    uint256 public ghostPaidStudents;
    uint256 public ghostRefunded;
    mapping(uint256 => uint256) public ghostPaidPerScholarship;
    mapping(bytes4 => uint256) public calls;

    constructor(FundMeUp f, address v, address[] memory s, address[] memory d) {
        fmu = f;
        verifier = v;
        students = s;
        donors = d;
        for (uint256 i; i < d.length; ++i) {
            vm.deal(d[i], 1_000_000 ether);
        }
    }

    function idsLength() external view returns (uint256) {
        return ids.length;
    }

    function _pickId(uint256 seed) internal view returns (uint256) {
        return ids[seed % ids.length];
    }

    function create(uint256 studentSeed, uint128 goal, uint8 n, uint256 days_) external {
        address st = students[studentSeed % students.length];
        goal = uint128(bound(goal, 1, 1000 ether));
        n = uint8(bound(n, 1, 12));
        uint16[] memory w = new uint16[](n);
        uint16 left = 10_000;
        for (uint256 i; i < n - 1; ++i) {
            w[i] = left / uint16(n - i);
            left -= w[i];
        }
        w[n - 1] = left;
        uint40 deadline = uint40(block.timestamp + bound(days_, 1, 700) * 1 days);
        vm.prank(st);
        ids.push(fmu.createScholarship(goal, deadline, w, "ipfs://h"));
        calls[this.create.selector]++;
    }

    function fund(uint256 idSeed, uint256 donorSeed, uint256 amount) external {
        if (ids.length == 0) return;
        uint256 sid = _pickId(idSeed);
        FundMeUp.Scholarship memory s = fmu.getScholarship(sid);
        if (s.status != FundMeUp.Status.Active || block.timestamp > s.deadline) return;
        uint256 remaining = s.goal - s.raised;
        if (remaining == 0) return;
        amount = bound(amount, 1, remaining);
        vm.prank(donors[donorSeed % donors.length]);
        fmu.fund{value: amount}(sid);
        ghostDeposited += amount;
        calls[this.fund.selector]++;
    }

    function submit(uint256 idSeed) external {
        if (ids.length == 0) return;
        uint256 sid = _pickId(idSeed);
        FundMeUp.Scholarship memory s = fmu.getScholarship(sid);
        vm.prank(s.student);
        try fmu.submitProof(sid, "ipfs://p") {
            calls[this.submit.selector]++;
        } catch {}
    }

    function approve(uint256 idSeed, uint8 risk) external {
        if (ids.length == 0) return;
        vm.prank(verifier);
        try fmu.approveMilestone(_pickId(idSeed), uint8(bound(risk, 0, 100))) {
            calls[this.approve.selector]++;
        } catch {}
    }

    function reject(uint256 idSeed) external {
        if (ids.length == 0) return;
        vm.prank(verifier);
        try fmu.rejectMilestone(_pickId(idSeed), "r") {
            calls[this.reject.selector]++;
        } catch {}
    }

    function withdraw(uint256 idSeed) external {
        if (ids.length == 0) return;
        uint256 sid = _pickId(idSeed);
        address st = fmu.getScholarship(sid).student;
        uint256 owed = fmu.claimable(sid);
        if (owed == 0) return;
        uint256 before = st.balance;
        vm.prank(st);
        fmu.withdraw(sid);
        assertEq(st.balance - before, owed);
        ghostPaidStudents += owed;
        ghostPaidPerScholarship[sid] += owed;
        calls[this.withdraw.selector]++;
    }

    function cancel(uint256 idSeed) external {
        if (ids.length == 0) return;
        vm.prank(verifier);
        try fmu.cancel(_pickId(idSeed), "c") {
            calls[this.cancel.selector]++;
        } catch {}
    }

    function refund(uint256 idSeed, uint256 donorSeed) external {
        if (ids.length == 0) return;
        uint256 sid = _pickId(idSeed);
        address d = donors[donorSeed % donors.length];
        uint256 owed = fmu.refundableOf(sid, d);
        if (owed == 0) return;
        vm.prank(d);
        fmu.refund(sid);
        ghostRefunded += owed;
        calls[this.refund.selector]++;
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 1 hours, 60 days));
    }

    function expire(uint256 idSeed) external {
        if (ids.length == 0) return;
        try fmu.cancelExpired(_pickId(idSeed)) {
            calls[this.expire.selector]++;
        } catch {}
    }

    function donorList() external view returns (address[] memory) {
        return donors;
    }
}
