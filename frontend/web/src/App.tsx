import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface SubscriptionData {
  id: number;
  name: string;
  contentId: string;
  subscriberCount: string;
  monthlyPrice: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
  encryptedValueHandle?: string;
}

interface SubscriptionStats {
  totalRevenue: number;
  activeSubscribers: number;
  averagePrice: number;
  growthRate: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [subscriptions, setSubscriptions] = useState<SubscriptionData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingSubscription, setCreatingSubscription] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newSubscriptionData, setNewSubscriptionData] = useState({ name: "", contentId: "", subscriberCount: "", monthlyPrice: "" });
  const [selectedSubscription, setSelectedSubscription] = useState<SubscriptionData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ monthlyPrice: number | null; subscriberCount: number | null }>({ monthlyPrice: null, subscriberCount: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [operationHistory, setOperationHistory] = useState<string[]>([]);
  const [stats, setStats] = useState<SubscriptionStats>({ totalRevenue: 0, activeSubscribers: 0, averagePrice: 0, growthRate: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ visible: true, status: "error", message: "FHEVM initialization failed." });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const addToHistory = (operation: string) => {
    setOperationHistory(prev => [`${new Date().toLocaleTimeString()}: ${operation}`, ...prev.slice(0, 9)]);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setSubscriptions([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const subscriptionsList: SubscriptionData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          subscriptionsList.push({
            id: parseInt(businessId.replace('sub-', '')) || Date.now(),
            name: businessData.name,
            contentId: businessId,
            subscriberCount: businessId,
            monthlyPrice: businessId,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setSubscriptions(subscriptionsList);
      calculateStats(subscriptionsList);
      addToHistory("Loaded subscription data");
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setSubscriptions([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateStats = (data: SubscriptionData[]) => {
    const totalRevenue = data.reduce((sum, item) => sum + (item.publicValue1 || 0), 0);
    const activeSubscribers = data.length;
    const averagePrice = activeSubscribers > 0 ? totalRevenue / activeSubscribers : 0;
    const growthRate = activeSubscribers > 0 ? (data.filter(item => item.isVerified).length / activeSubscribers) * 100 : 0;
    setStats({ totalRevenue, activeSubscribers, averagePrice, growthRate });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Please connect your wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM initialization in progress" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createSubscription = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingSubscription(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating subscription with FHE encryption..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      const monthlyPrice = parseInt(newSubscriptionData.monthlyPrice) || 0;
      const businessId = `sub-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, monthlyPrice);
      const tx = await contract.createBusinessData(
        businessId,
        newSubscriptionData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newSubscriptionData.subscriberCount) || 0,
        0,
        "Premium Subscription Tier"
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction confirmation..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Subscription created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      addToHistory(`Created subscription: ${newSubscriptionData.name}`);
      setShowCreateModal(false);
      setNewSubscriptionData({ name: "", contentId: "", subscriberCount: "", monthlyPrice: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingSubscription(false); 
    }
  };

  const handleDecryptClick = async (contentId: string) => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet to decrypt" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(contentId);
  };

  const decryptData = async (contentId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(contentId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ visible: true, status: "success", message: "Data already verified" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        addToHistory(`Decrypted verified data: ${storedValue}`);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(contentId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(contentId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      addToHistory(`Decrypted and verified: ${clearValue}`);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ visible: true, status: "success", message: "Data already verified" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ visible: true, status: "error", message: "Decryption failed: " + (e.message || "Unknown error") });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const filteredSubscriptions = subscriptions.filter(sub => 
    sub.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    sub.creator.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted subscription hub...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FHE Premium Hub</h1>
        </div>
        <div className="header-actions">
          <button onClick={handleCreateClick} className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>
            + New Subscription
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="stats-panel">
          <div className="stat-card">
            <div className="stat-icon">💰</div>
            <div className="stat-details">
              <div className="stat-value">${stats.totalRevenue.toFixed(2)}</div>
              <div className="stat-label">Total Revenue</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">👥</div>
            <div className="stat-details">
              <div className="stat-value">{stats.activeSubscribers}</div>
              <div className="stat-label">Active Subscribers</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">📈</div>
            <div className="stat-details">
              <div className="stat-value">${stats.averagePrice.toFixed(2)}</div>
              <div className="stat-label">Avg Price</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">🚀</div>
            <div className="stat-details">
              <div className="stat-value">{stats.growthRate.toFixed(1)}%</div>
              <div className="stat-label">Growth Rate</div>
            </div>
          </div>
        </div>

        <div className="content-panel">
          <div className="panel-header">
            <h2>Premium Subscriptions</h2>
            <div className="header-controls">
              <div className="search-box">
                <input 
                  type="text" 
                  placeholder="Search subscriptions..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="subscriptions-list">
            {filteredSubscriptions.length === 0 ? (
              <div className="empty-state">
                <p>No subscriptions found</p>
                <button className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`} onClick={handleCreateClick}>
                  {!isConnected ? "Connect Wallet to Create" : "Create First Subscription"}
                </button>
              </div>
            ) : filteredSubscriptions.map((sub, index) => (
              <div className="subscription-card" key={index} onClick={() => setSelectedSubscription(sub)}>
                <div className="card-header">
                  <h3>{sub.name}</h3>
                  <span className={`status-badge ${sub.isVerified ? 'verified' : 'encrypted'}`}>
                    {sub.isVerified ? '🔓 Verified' : '🔐 Encrypted'}
                  </span>
                </div>
                <div className="card-body">
                  <div className="data-row">
                    <span>Creator:</span>
                    <strong>{sub.creator.substring(0, 6)}...{sub.creator.substring(38)}</strong>
                  </div>
                  <div className="data-row">
                    <span>Subscribers:</span>
                    <strong>{sub.publicValue1}</strong>
                  </div>
                  <div className="data-row">
                    <span>Monthly Price:</span>
                    <strong>
                      {sub.isVerified && sub.decryptedValue ? 
                        `$${sub.decryptedValue}` : 
                        "🔒 FHE Encrypted"
                      }
                    </strong>
                  </div>
                  <div className="data-row">
                    <span>Created:</span>
                    <strong>{new Date(sub.timestamp * 1000).toLocaleDateString()}</strong>
                  </div>
                </div>
                <div className="card-footer">
                  {!sub.isVerified && isConnected && isInitialized && (
                    <button className="decrypt-btn" onClick={(e) => { e.stopPropagation(); handleDecryptClick(sub.contentId); }}>
                      🔓 Decrypt Price
                    </button>
                  )}
                  {sub.isVerified && (
                    <button className="view-btn" onClick={(e) => { e.stopPropagation(); setSelectedSubscription(sub); }}>
                      👁 View Details
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="side-panel">
          <div className="operation-history">
            <h3>Operation History</h3>
            <div className="history-list">
              {operationHistory.map((entry, index) => (
                <div className="history-entry" key={index}>
                  <div className="entry-time">{entry.split(':')[0]}</div>
                  <div className="entry-desc">{entry.split(':').slice(1).join(':')}</div>
                </div>
              ))}
            </div>
          </div>
          
          <div className="fhe-info-panel">
            <h3>FHE Privacy Process</h3>
            <div className="process-step">
              <div className="step-number">1</div>
              <div className="step-content">
                <h4>Encrypt</h4>
                <p>Subscription price encrypted with FHE 🔐</p>
              </div>
            </div>
            <div className="process-step">
              <div className="step-number">2</div>
              <div className="step-content">
                <h4>Store</h4>
                <p>Encrypted data stored on-chain</p>
              </div>
            </div>
            <div className="process-step">
              <div className="step-number">3</div>
              <div className="step-content">
                <h4>Decrypt</h4>
                <p>Offline decryption with relayer-sdk</p>
              </div>
            </div>
            <div className="process-step">
              <div className="step-number">4</div>
              <div className="step-content">
                <h4>Verify</h4>
                <p>On-chain verification with FHE.checkSignatures</p>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Premium Subscription</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE 🔐 Encryption</strong>
                <p>Monthly price will be encrypted with FHE 🔐 (Integer only)</p>
              </div>
              <div className="form-group">
                <label>Subscription Name *</label>
                <input type="text" value={newSubscriptionData.name} onChange={(e) => setNewSubscriptionData({...newSubscriptionData, name: e.target.value})} placeholder="Enter name..." />
              </div>
              <div className="form-group">
                <label>Monthly Price (Integer) *</label>
                <input type="number" value={newSubscriptionData.monthlyPrice} onChange={(e) => setNewSubscriptionData({...newSubscriptionData, monthlyPrice: e.target.value})} placeholder="Enter price..." />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
              <div className="form-group">
                <label>Subscriber Count *</label>
                <input type="number" value={newSubscriptionData.subscriberCount} onChange={(e) => setNewSubscriptionData({...newSubscriptionData, subscriberCount: e.target.value})} placeholder="Enter count..." />
                <div className="data-type-label">Public Data</div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button onClick={createSubscription} disabled={creatingSubscription || isEncrypting || !newSubscriptionData.name || !newSubscriptionData.monthlyPrice || !newSubscriptionData.subscriberCount} className="submit-btn">
                {creatingSubscription || isEncrypting ? "Encrypting..." : "Create Subscription"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedSubscription && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Subscription Details</h2>
              <button onClick={() => { setSelectedSubscription(null); setDecryptedData({ monthlyPrice: null, subscriberCount: null }); }} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="detail-grid">
                <div className="detail-item">
                  <span>Name:</span>
                  <strong>{selectedSubscription.name}</strong>
                </div>
                <div className="detail-item">
                  <span>Creator:</span>
                  <strong>{selectedSubscription.creator.substring(0, 6)}...{selectedSubscription.creator.substring(38)}</strong>
                </div>
                <div className="detail-item">
                  <span>Created:</span>
                  <strong>{new Date(selectedSubscription.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="detail-item">
                  <span>Subscribers:</span>
                  <strong>{selectedSubscription.publicValue1}</strong>
                </div>
                <div className="detail-item">
                  <span>Monthly Price:</span>
                  <strong>
                    {selectedSubscription.isVerified && selectedSubscription.decryptedValue ? 
                      `$${selectedSubscription.decryptedValue} (Verified)` : 
                      decryptedData.monthlyPrice !== null ? 
                      `$${decryptedData.monthlyPrice} (Local)` : 
                      "🔒 Encrypted"
                    }
                  </strong>
                </div>
                <div className="detail-item">
                  <span>Status:</span>
                  <strong className={selectedSubscription.isVerified ? "verified-text" : "encrypted-text"}>
                    {selectedSubscription.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                  </strong>
                </div>
              </div>
              <div className="decrypt-section">
                <h3>FHE Privacy Decryption</h3>
                <p>Decrypt the monthly price using FHE verification process.</p>
                {!isConnected ? (
                  <button className="decrypt-btn disabled">🔐 Connect Wallet to Decrypt</button>
                ) : !isInitialized ? (
                  <button className="decrypt-btn disabled">⏳ FHEVM Initializing...</button>
                ) : (
                  <button className={`decrypt-btn ${(selectedSubscription.isVerified || decryptedData.monthlyPrice !== null) ? 'decrypted' : ''}`} onClick={async () => {
                    const result = await handleDecryptClick(selectedSubscription.contentId);
                    if (result !== null) {
                      setDecryptedData({ monthlyPrice: result, subscriberCount: result });
                    }
                  }} disabled={isDecrypting}>
                    {isDecrypting ? "🔓 Decrypting..." : selectedSubscription.isVerified ? "✅ Verified" : decryptedData.monthlyPrice !== null ? "🔄 Re-verify" : "🔓 Decrypt Price"}
                  </button>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => { setSelectedSubscription(null); setDecryptedData({ monthlyPrice: null, subscriberCount: null }); }} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;