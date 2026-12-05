// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {FundMeUp, IStudentIdentity} from "../src/FundMeUp.sol";
import {StudentIdentity} from "../src/StudentIdentity.sol";

/// forge script script/Deploy.s.sol --rpc-url base_sepolia --broadcast --verify
/// Env: PRIVATE_KEY (deployer, becomes admin + verifier), optional RELAYER (gets VERIFIER_ROLE
/// so the demo backend can mint credentials and approve milestones).
contract Deploy is Script {
    function run() external returns (StudentIdentity identity, FundMeUp fmu) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address admin = vm.addr(pk);
        address relayer = vm.envOr("RELAYER", address(0));

        vm.startBroadcast(pk);
        identity = new StudentIdentity(admin);
        fmu = new FundMeUp(admin, IStudentIdentity(address(identity)));
        if (relayer != address(0)) {
            identity.grantRole(identity.VERIFIER_ROLE(), relayer);
            fmu.grantRole(fmu.VERIFIER_ROLE(), relayer);
        }
        vm.stopBroadcast();

        console2.log("StudentIdentity", address(identity));
        console2.log("FundMeUp       ", address(fmu));
    }
}
