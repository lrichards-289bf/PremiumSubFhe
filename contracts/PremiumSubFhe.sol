pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract PremiumSubFhe is ZamaEthereumConfig {
    
    struct Subscription {
        string contentId;              
        euint32 encryptedKey;          
        uint256 price;                 
        uint256 duration;              
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedKey;           
        bool isActive;                 
    }
    
    mapping(string => Subscription) public subscriptions;
    string[] public subscriptionIds;
    
    event SubscriptionCreated(string indexed contentId, address indexed creator);
    event SubscriptionVerified(string indexed contentId, uint32 decryptedKey);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createSubscription(
        string calldata contentId,
        string calldata name,
        externalEuint32 encryptedKey,
        bytes calldata inputProof,
        uint256 price,
        uint256 duration,
        string calldata description
    ) external {
        require(bytes(subscriptions[contentId].contentId).length == 0, "Subscription already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedKey, inputProof)), "Invalid encrypted key");
        
        subscriptions[contentId] = Subscription({
            contentId: name,
            encryptedKey: FHE.fromExternal(encryptedKey, inputProof),
            price: price,
            duration: duration,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedKey: 0,
            isActive: false
        });
        
        FHE.allowThis(subscriptions[contentId].encryptedKey);
        FHE.makePubliclyDecryptable(subscriptions[contentId].encryptedKey);
        
        subscriptionIds.push(contentId);
        emit SubscriptionCreated(contentId, msg.sender);
    }
    
    function verifySubscription(
        string calldata contentId, 
        bytes memory abiEncodedClearKey,
        bytes memory decryptionProof
    ) external {
        require(bytes(subscriptions[contentId].contentId).length > 0, "Subscription does not exist");
        require(!subscriptions[contentId].isActive, "Subscription already active");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(subscriptions[contentId].encryptedKey);
        
        FHE.checkSignatures(cts, abiEncodedClearKey, decryptionProof);
        
        uint32 decodedKey = abi.decode(abiEncodedClearKey, (uint32));
        
        subscriptions[contentId].decryptedKey = decodedKey;
        subscriptions[contentId].isActive = true;
        
        emit SubscriptionVerified(contentId, decodedKey);
    }
    
    function getEncryptedKey(string calldata contentId) external view returns (euint32) {
        require(bytes(subscriptions[contentId].contentId).length > 0, "Subscription does not exist");
        return subscriptions[contentId].encryptedKey;
    }
    
    function getSubscription(string calldata contentId) external view returns (
        string memory name,
        uint256 price,
        uint256 duration,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isActive,
        uint32 decryptedKey
    ) {
        require(bytes(subscriptions[contentId].contentId).length > 0, "Subscription does not exist");
        Subscription storage sub = subscriptions[contentId];
        
        return (
            sub.contentId,
            sub.price,
            sub.duration,
            sub.description,
            sub.creator,
            sub.timestamp,
            sub.isActive,
            sub.decryptedKey
        );
    }
    
    function getAllSubscriptionIds() external view returns (string[] memory) {
        return subscriptionIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}