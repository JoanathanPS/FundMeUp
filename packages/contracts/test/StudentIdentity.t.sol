// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {StudentIdentity, IERC5192} from "../src/StudentIdentity.sol";

contract StudentIdentityTest is Base {
    function test_verify_mintsLockedToken() public view {
        uint256 tokenId = id_.tokenOf(student);
        assertEq(tokenId, 1);
        assertEq(id_.ownerOf(1), student);
        assertTrue(id_.isVerified(student));
        assertTrue(id_.locked(1));
        assertEq(id_.credentialOf(student).institution, "IIT Madras");
    }

    function test_verify_onePerStudent() public {
        vm.prank(verifier);
        vm.expectRevert(abi.encodeWithSelector(StudentIdentity.AlreadyVerified.selector, student));
        id_.verify(student, "Other", "X", 50);
    }

    function test_verify_scoreBound() public {
        vm.prank(verifier);
        vm.expectRevert(StudentIdentity.InvalidScore.selector);
        id_.verify(alice, "U", "P", 101);
    }

    function test_transfersBlocked() public {
        vm.startPrank(student);
        vm.expectRevert(StudentIdentity.Soulbound.selector);
        id_.transferFrom(student, alice, 1);
        vm.expectRevert(StudentIdentity.Soulbound.selector);
        id_.safeTransferFrom(student, alice, 1);
        vm.expectRevert(StudentIdentity.Soulbound.selector);
        id_.approve(alice, 1);
        vm.expectRevert(StudentIdentity.Soulbound.selector);
        id_.setApprovalForAll(alice, true);
        vm.stopPrank();
    }

    function test_revoke_keepsTokenButDeactivates() public {
        vm.prank(verifier);
        id_.revoke(student);
        assertFalse(id_.isVerified(student));
        assertEq(id_.ownerOf(1), student);
        assertFalse(id_.credentialOf(student).active);

        vm.prank(verifier);
        vm.expectRevert(abi.encodeWithSelector(StudentIdentity.NotVerified.selector, student));
        id_.revoke(student);
    }

    function test_onlyVerifierMints() public {
        vm.prank(alice);
        vm.expectRevert();
        id_.verify(alice, "U", "P", 10);
    }

    function test_supportsInterfaces() public view {
        assertTrue(id_.supportsInterface(type(IERC5192).interfaceId));
        assertTrue(id_.supportsInterface(0x80ac58cd)); // ERC721
        assertTrue(id_.supportsInterface(0x7965db0b)); // AccessControl
    }

    function test_tokenURI_isOnChainJson() public {
        string memory uri = id_.tokenURI(1);
        assertEq(_prefix(uri, 29), "data:application/json;base64,");

        vm.prank(verifier);
        id_.verify(alice, 'Evil"><script>', "P", 1); // escaped, must not break JSON
        id_.tokenURI(2);
    }

    function testFuzz_tokenURI_neverReverts(string calldata inst, string calldata prog) public {
        vm.prank(verifier);
        uint256 t = id_.verify(alice, inst, prog, 7);
        id_.tokenURI(t);
    }

    function _prefix(string memory s, uint256 n) private pure returns (string memory) {
        bytes memory b = bytes(s);
        bytes memory out = new bytes(n);
        for (uint256 i; i < n; ++i) {
            out[i] = b[i];
        }
        return string(out);
    }
}
