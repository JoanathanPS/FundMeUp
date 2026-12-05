// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FundMeUp, IStudentIdentity} from "../../src/FundMeUp.sol";
import {StudentIdentity} from "../../src/StudentIdentity.sol";
import {Handler} from "./Handler.sol";

/// @notice The money always adds up, whatever order things happen in.
contract EscrowInvariants is Test {
    FundMeUp internal fmu;
    Handler internal handler;

    function setUp() public {
        address admin = makeAddr("admin");
        StudentIdentity sid = new StudentIdentity(admin);
        fmu = new FundMeUp(admin, IStudentIdentity(address(sid)));

        address[] memory students = new address[](3);
        address[] memory donors = new address[](4);
        for (uint256 i; i < 3; ++i) {
            students[i] = makeAddr(string.concat("student", vm.toString(i)));
            vm.prank(admin);
            sid.verify(students[i], "Uni", "CS", 80);
        }
        for (uint256 i; i < 4; ++i) {
            donors[i] = makeAddr(string.concat("donor", vm.toString(i)));
        }

        handler = new Handler(fmu, admin, students, donors);
        targetContract(address(handler));
    }

    /// balance == deposits - payouts - refunds  (no wei created or lost)
    function invariant_balanceMatchesGhostLedger() public view {
        assertEq(
            address(fmu).balance,
            handler.ghostDeposited() - handler.ghostPaidStudents() - handler.ghostRefunded()
        );
    }

    /// per scholarship: escrowed() sums to the contract balance
    function invariant_escrowedSumsToBalance() public view {
        uint256 sum;
        for (uint256 i; i < handler.idsLength(); ++i) {
            sum += fmu.escrowed(handler.ids(i));
        }
        assertEq(sum, address(fmu).balance);
    }

    /// solvency: everything currently owed (student claim + outstanding refunds) is covered
    function invariant_solvent() public view {
        address[] memory donors = handler.donorList();
        for (uint256 i; i < handler.idsLength(); ++i) {
            uint256 id = handler.ids(i);
            uint256 owed = fmu.claimable(id);
            for (uint256 d; d < donors.length; ++d) {
                owed += fmu.refundableOf(id, donors[d]);
            }
            assertLe(owed, fmu.escrowed(id));
        }
    }

    /// a student is never paid more than was raised, nor more than unlocked
    function invariant_studentNeverOverpaid() public view {
        for (uint256 i; i < handler.idsLength(); ++i) {
            uint256 id = handler.ids(i);
            FundMeUp.Scholarship memory s = fmu.getScholarship(id);
            assertLe(s.withdrawn, fmu.unlocked(id));
            assertLe(fmu.unlocked(id), s.raised);
            assertLe(s.approvedBps, 10_000);
            assertLe(s.raised, s.goal);
        }
    }

    function afterInvariant() external view {
        // keeps the call distribution visible with -vv
        handler.calls(Handler.fund.selector);
    }
}
