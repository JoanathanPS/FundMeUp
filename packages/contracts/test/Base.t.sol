// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FundMeUp, IStudentIdentity} from "../src/FundMeUp.sol";
import {StudentIdentity} from "../src/StudentIdentity.sol";

abstract contract Base is Test {
    FundMeUp internal fmu;
    StudentIdentity internal id_;

    address internal admin = makeAddr("admin");
    address internal verifier = makeAddr("verifier");
    address internal student = makeAddr("student");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    uint128 internal constant GOAL = 10 ether;

    function setUp() public virtual {
        vm.warp(1_750_000_000);
        id_ = new StudentIdentity(admin);
        fmu = new FundMeUp(admin, IStudentIdentity(address(id_)));
        vm.startPrank(admin);
        fmu.grantRole(fmu.VERIFIER_ROLE(), verifier);
        id_.grantRole(id_.VERIFIER_ROLE(), verifier);
        vm.stopPrank();

        vm.prank(verifier);
        id_.verify(student, "IIT Madras", "B.Tech CSE", 92);

        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
    }

    function _bps(uint16 a, uint16 b, uint16 c) internal pure returns (uint16[] memory w) {
        w = new uint16[](3);
        (w[0], w[1], w[2]) = (a, b, c);
    }

    function _create() internal returns (uint256) {
        vm.prank(student);
        return fmu.createScholarship(
            GOAL, uint40(block.timestamp + 180 days), _bps(5000, 3000, 2000), "ipfs://story"
        );
    }

    function _fund(uint256 sid, address who, uint256 amt) internal {
        vm.prank(who);
        fmu.fund{value: amt}(sid);
    }

    function _pass(uint256 sid) internal {
        vm.prank(student);
        fmu.submitProof(sid, "ipfs://proof");
        vm.prank(verifier);
        fmu.approveMilestone(sid, 12);
    }
}
