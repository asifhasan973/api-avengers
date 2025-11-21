import React, { useState, useEffect, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './components/Login';
import Register from './components/Register';

const API_URL = import.meta.env.VITE_API_URL || 'https://localhost';

function Dashboard() {
  const { user, logout, token } = useAuth();
  const [campaigns, setCampaigns] = useState([]);
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [paymentBanner, setPaymentBanner] = useState(null);

  // New State for History
  const [historyUserId, setHistoryUserId] = useState(user._id);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Admin State
  const [newCampaign, setNewCampaign] = useState({ title: '', description: '', targetAmount: '' });
  const [adminLoading, setAdminLoading] = useState(false);

  const fetchCampaigns = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/campaigns`);
      const data = await res.json();
      setCampaigns(data);
    } catch (err) {
      console.error('Error fetching campaigns:', err);
    }
  }, []);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  const handleDonate = async (e) => {
    e.preventDefault();
    if (!selectedCampaign || !amount) return;

    setLoading(true);
    setMessage('');

    const idempotencyKey = uuidv4();

    try {
      // Step 1: Create donation pledge
      const donateRes = await fetch(`${API_URL}/donate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'idempotency-key': idempotencyKey,
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          userId: user._id,
          campaignId: selectedCampaign._id,
          amount: Number(amount),
          currency: 'BDT'
        })
      });

      const donateData = await donateRes.json();

      if (!donateRes.ok) {
        setMessage(`Error: ${donateData.error}`);
        setLoading(false);
        return;
      }

      // Step 2: Initiate payment with SSLCommerz
      const paymentRes = await fetch(`${API_URL}/payment/create-payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          pledgeId: donateData.pledge._id,
          userId: user._id,
          campaignId: selectedCampaign._id,
          amount: Number(amount),
          currency: 'BDT'
        })
      });

      const paymentData = await paymentRes.json();

      if (paymentRes.ok && paymentData.url) {
        // Step 3: Redirect to SSLCommerz payment page
        setMessage('Redirecting to payment gateway...');
        setTimeout(() => {
          window.location.href = paymentData.url;
        }, 1000);
      } else {
        setMessage(`Payment Error: ${paymentData.error || 'Unknown error'}`);
        setLoading(false);
      }
    } catch (err) {
      setMessage('Network Error');
      setLoading(false);
    }
  };

  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const targetUserId = historyUserId || user._id;
      const res = await fetch(`${API_URL}/donations?userId=${targetUserId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      setHistory(data);
    } catch (err) {
      console.error('Error fetching history:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [API_URL, historyUserId, token, user._id]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('paymentStatus');
    const messageParam = params.get('message');
    const tranId = params.get('tran_id');

    if (paymentStatus) {
      let feedback = '';
      if (paymentStatus === 'success') {
        feedback = `Payment successful! Transaction: ${tranId || ''}`;
        fetchHistory();
        fetchCampaigns();
      } else if (paymentStatus === 'cancelled') {
        feedback = 'Payment was cancelled.';
      } else {
        feedback = messageParam || 'Payment failed.';
      }

      setPaymentBanner({ status: paymentStatus, text: feedback });
      setMessage(feedback);

      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [fetchCampaigns, fetchHistory]);

  const handleCreateCampaign = async (e) => {
    e.preventDefault();
    if (!newCampaign.title || !newCampaign.targetAmount) return;

    setAdminLoading(true);
    try {
      const res = await fetch(`${API_URL}/campaigns`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          title: newCampaign.title,
          description: newCampaign.description,
          targetAmount: Number(newCampaign.targetAmount)
        })
      });

      if (res.ok) {
        setNewCampaign({ title: '', description: '', targetAmount: '' });
        fetchCampaigns(); // Refresh list
        alert('Campaign Created Successfully!');
      } else {
        alert('Failed to create campaign');
      }
    } catch (err) {
      console.error(err);
      alert('Network Error');
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 py-10 px-4">
      <div className="max-w-4xl mx-auto space-y-8">

        {/* Header */}
        <header className="flex justify-between items-center bg-white p-6 rounded-lg shadow-sm">
          <div>
            <h1 className="text-3xl font-bold text-blue-600">Api Avengers</h1>
            <p className="text-gray-600">Welcome, {user.name} ({user.role})</p>
          </div>
          <button
            onClick={logout}
            className="bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600 transition"
          >
            Logout
          </button>
        </header>

        {/* Donation Form */}
        <div className="bg-white p-6 rounded-lg shadow-md">
            <h2 className="text-2xl font-semibold mb-4">Make a Donation</h2>

            {paymentBanner && (
              <div className={`p-4 mb-4 rounded ${paymentBanner.status === 'success' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                {paymentBanner.text}
              </div>
            )}

          {message && (
            <div className={`p-4 mb-4 rounded ${message.includes('Success') || message.includes('successful') || message.includes('Redirecting') ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
              {message}
            </div>
          )}

          <form onSubmit={handleDonate} className="space-y-4">
            {/* User ID is now handled automatically from context */}

            <div>
              <label className="block text-sm font-medium text-gray-700">Select Campaign</label>
              <select
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border"
                value={selectedCampaign?._id || ''}
                onChange={(e) => setSelectedCampaign(campaigns.find(c => c._id === e.target.value))}
              >
                <option value="">-- Select a Campaign --</option>
                {campaigns.map(c => (
                  <option key={c._id} value={c._id}>
                    {c.title} (Raised: {c.currentAmount} / {c.targetAmount})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700">Amount (BDT)</label>
              <input
                type="number"
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter amount"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !selectedCampaign}
              className="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 disabled:bg-gray-400"
            >
              {loading ? 'Processing...' : 'Donate Now'}
            </button>
          </form>
        </div>

        {/* Donation History Section */}
        <div className="bg-white p-6 rounded-lg shadow-md">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-2xl font-semibold">Your Donation History</h2>
            <button
              onClick={() => fetchHistory()}
              className="bg-gray-800 text-white py-2 px-4 rounded-md hover:bg-gray-900 text-sm"
              disabled={historyLoading}
            >
              {historyLoading ? 'Loading...' : 'Refresh History'}
            </button>
          </div>

          {history.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Campaign</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Amount</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {history.map((pledge) => (
                    <tr key={pledge._id}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {/* Try to find campaign title if available */}
                        {campaigns.find(c => c._id === pledge.campaignId)?.title || pledge.campaignId}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{pledge.amount} {pledge.currency}</td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full
                          ${pledge.status === 'CAPTURED' ? 'bg-green-100 text-green-800' :
                            pledge.status === 'FAILED' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'}`}>
                          {pledge.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {new Date(pledge.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-gray-500 text-center py-4">No donations found. Click refresh to check.</p>
          )}
        </div>

        {/* Admin Panel Section - Protected */}
        {user.role === 'ADMIN' && (
          <div className="bg-white p-6 rounded-lg shadow-md border-t-4 border-blue-600">
            <h2 className="text-2xl font-semibold mb-4">Admin – Manage Campaigns</h2>

            {/* Create Campaign Form */}
            <form onSubmit={handleCreateCampaign} className="mb-8 space-y-4 bg-gray-50 p-4 rounded">
              <h3 className="text-lg font-medium">Create New Campaign</h3>
              <div>
                <label className="block text-sm font-medium text-gray-700">Title</label>
                <input
                  type="text"
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border"
                  value={newCampaign.title}
                  onChange={(e) => setNewCampaign({ ...newCampaign, title: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Description</label>
                <input
                  type="text"
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border"
                  value={newCampaign.description}
                  onChange={(e) => setNewCampaign({ ...newCampaign, description: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Target Amount</label>
                <input
                  type="number"
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border"
                  value={newCampaign.targetAmount}
                  onChange={(e) => setNewCampaign({ ...newCampaign, targetAmount: e.target.value })}
                  required
                />
              </div>
              <button
                type="submit"
                className="bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700"
                disabled={adminLoading}
              >
                {adminLoading ? 'Creating...' : 'Create Campaign'}
              </button>
            </form>

            {/* Campaign List Table */}
            <h3 className="text-lg font-medium mb-2">All Campaigns</h3>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Title</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Target</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Raised</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Created At</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {campaigns.map((camp) => (
                    <tr key={camp._id}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{camp.title}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{camp.targetAmount}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-green-600 font-bold">{camp.currentAmount}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {new Date(camp.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

function AppContent() {
  const { user } = useAuth();
  const [isRegistering, setIsRegistering] = useState(false);

  if (!user) {
    if (isRegistering) {
      return <Register onSwitchToLogin={() => setIsRegistering(false)} />;
    }
    return <Login onSwitchToRegister={() => setIsRegistering(true)} />;
  }

  return <Dashboard />;
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
