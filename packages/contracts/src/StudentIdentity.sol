// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @dev ERC-5192: Minimal Soulbound NFTs.
interface IERC5192 {
    event Locked(uint256 tokenId);
    event Unlocked(uint256 tokenId);

    function locked(uint256 tokenId) external view returns (bool);
}

/// @title StudentIdentity
/// @author Team Slackly (FundMeUp)
/// @notice Soulbound (non-transferable) credential minted to a student after a verifier
///         has checked their enrolment. FundMeUp only lets verified students open a
///         scholarship, so this token is the gate between "a wallet" and "a student".
/// @dev One token per student. Revocation flips `active` instead of burning so the
///      history stays on-chain. Metadata is fully on-chain (JSON + SVG, base64).
contract StudentIdentity is ERC721, AccessControl, IERC5192 {
    using Strings for uint256;

    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");

    struct Credential {
        string institution;
        string program;
        uint8 aiScore; // 0-100 confidence from the off-chain document check
        uint64 verifiedAt;
        address verifier;
        bool active;
    }

    uint256 public totalMinted;
    mapping(uint256 tokenId => Credential) private _credentials;
    mapping(address student => uint256 tokenId) public tokenOf;

    event StudentVerified(
        address indexed student, uint256 indexed tokenId, string institution, uint8 aiScore
    );
    event VerificationRevoked(address indexed student, uint256 indexed tokenId, address by);

    error AlreadyVerified(address student);
    error NotVerified(address student);
    error InvalidScore();
    error ZeroAddress();
    error Soulbound();

    constructor(address admin) ERC721("FundMeUp Verified Student", "FMUS") {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(VERIFIER_ROLE, admin);
    }

    // ------------------------------------------------------------------ verifier

    function verify(
        address student,
        string calldata institution,
        string calldata program,
        uint8 aiScore
    ) external onlyRole(VERIFIER_ROLE) returns (uint256 tokenId) {
        if (student == address(0)) revert ZeroAddress();
        if (tokenOf[student] != 0) revert AlreadyVerified(student);
        if (aiScore > 100) revert InvalidScore();

        tokenId = ++totalMinted;
        tokenOf[student] = tokenId;
        _credentials[tokenId] = Credential({
            institution: institution,
            program: program,
            aiScore: aiScore,
            verifiedAt: uint64(block.timestamp),
            verifier: msg.sender,
            active: true
        });

        _mint(student, tokenId); // _mint, not _safeMint: credentials go to EOAs and smart wallets alike
        emit Locked(tokenId);
        emit StudentVerified(student, tokenId, institution, aiScore);
    }

    function revoke(address student) external onlyRole(VERIFIER_ROLE) {
        uint256 tokenId = tokenOf[student];
        if (tokenId == 0 || !_credentials[tokenId].active) revert NotVerified(student);
        _credentials[tokenId].active = false;
        emit VerificationRevoked(student, tokenId, msg.sender);
    }

    // ------------------------------------------------------------------ views

    function isVerified(address student) external view returns (bool) {
        uint256 tokenId = tokenOf[student];
        return tokenId != 0 && _credentials[tokenId].active;
    }

    function credentialOf(address student) external view returns (Credential memory) {
        uint256 tokenId = tokenOf[student];
        if (tokenId == 0) revert NotVerified(student);
        return _credentials[tokenId];
    }

    /// @inheritdoc IERC5192
    function locked(uint256 tokenId) external view returns (bool) {
        _requireOwned(tokenId);
        return true;
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        Credential memory c = _credentials[tokenId];
        string memory status = c.active ? "Verified" : "Revoked";
        string memory svg = string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240">',
            '<rect width="400" height="240" rx="18" fill="#0b1020"/>',
            '<text x="24" y="44" fill="#8b9cff" font-family="monospace" font-size="14">FUNDMEUP / STUDENT</text>',
            '<text x="24" y="104" fill="#fff" font-family="sans-serif" font-size="22">',
            _escape(c.institution),
            "</text>",
            '<text x="24" y="134" fill="#a3acc7" font-family="sans-serif" font-size="15">',
            _escape(c.program),
            "</text>",
            '<text x="24" y="210" fill="',
            c.active ? "#4ade80" : "#f87171",
            '" font-family="monospace" font-size="13">',
            status,
            " #",
            tokenId.toString(),
            "</text></svg>"
        );
        string memory json = string.concat(
            '{"name":"FundMeUp Student #',
            tokenId.toString(),
            '","description":"Soulbound enrolment credential. Non-transferable.","attributes":[',
            '{"trait_type":"Institution","value":"',
            _escape(c.institution),
            '"},{"trait_type":"Status","value":"',
            status,
            '"},{"trait_type":"AI score","value":',
            uint256(c.aiScore).toString(),
            '}],"image":"data:image/svg+xml;base64,',
            Base64.encode(bytes(svg)),
            '"}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, AccessControl)
        returns (bool)
    {
        return interfaceId == type(IERC5192).interfaceId || super.supportsInterface(interfaceId);
    }

    // ------------------------------------------------------------------ soulbound

    /// @dev Block every transfer; only mint (from == 0) is allowed. No burn either:
    ///      revocation keeps the record visible.
    function _update(address to, uint256 tokenId, address auth)
        internal
        override
        returns (address)
    {
        if (_ownerOf(tokenId) != address(0)) revert Soulbound();
        return super._update(to, tokenId, auth);
    }

    function approve(address, uint256) public pure override {
        revert Soulbound();
    }

    function setApprovalForAll(address, bool) public pure override {
        revert Soulbound();
    }

    /// @dev Strip characters that would break the JSON/SVG we build by hand.
    function _escape(string memory s) private pure returns (string memory) {
        bytes memory b = bytes(s);
        bytes memory out = new bytes(b.length);
        uint256 n;
        for (uint256 i; i < b.length; ++i) {
            bytes1 ch = b[i];
            if (ch == '"' || ch == "\\" || ch == "<" || ch == ">" || ch == "&" || uint8(ch) < 0x20)
            {
                continue;
            }
            out[n++] = ch;
        }
        assembly {
            mstore(out, n)
        }
        return string(out);
    }
}
