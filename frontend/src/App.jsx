import { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';

const API = import.meta.env.VITE_API_URL;
axios.defaults.withCredentials = true;

const OBJECTS = ['Account', 'Opportunity', 'Lead', 'Contact', 'Case'];
const FIELDS = {
  Account: ['Name', 'Industry', 'Phone', 'Website', 'BillingCity'],
  Opportunity: ['Name', 'StageName', 'Amount', 'CloseDate', 'Probability'],
  Lead: ['FirstName', 'LastName', 'Company', 'Status', 'Email'],
  Contact: ['FirstName', 'LastName', 'Email', 'Phone', 'Title'],
  Case: ['CaseNumber', 'Subject', 'Status', 'Priority', 'Origin']
};

function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [selectedObj, setSelectedObj] = useState('Account');
  const [records, setRecords] = useState([]);
  const [offset, setOffset] = useState(0);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [formData, setFormData] = useState({});
  const sentinelRef = useRef(null);

  // Check login status on load
  useEffect(() => {
    axios.get(`${API}/api/status`).then(res => setLoggedIn(res.data.loggedIn)).catch(() => {});
  }, []);

  // Load records when object changes
  const loadRecords = useCallback(async (obj, currentOffset) => {
    if (loading || done) return;
    setLoading(true);
    try {
      const res = await axios.get(`${API}/api/records/${obj}?offset=${currentOffset}`);
      const newRecords = res.data.records || [];
      setRecords(prev => currentOffset === 0 ? newRecords : [...prev, ...newRecords]);
      setOffset(currentOffset + newRecords.length);
      if (newRecords.length < 20) setDone(true);
    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  }, [loading, done]);

  useEffect(() => {
    if (!loggedIn) return;
    setRecords([]);
    setOffset(0);
    setDone(false);
    loadRecords(selectedObj, 0);
  }, [selectedObj, loggedIn]);

  // Infinite scroll
  useEffect(() => {
    if (!loggedIn) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && !loading && !done) {
        loadRecords(selectedObj, offset);
      }
    }, { threshold: 0.5 });
    if (sentinelRef.current) observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [loggedIn, selectedObj, offset, loading, done, loadRecords]);

  // Open create modal
  const openCreate = () => {
    setEditing(null);
    setFormData({});
    setShowModal(true);
  };

  // Open edit modal
  const openEdit = (rec) => {
    setEditing(rec);
    const data = {};
    FIELDS[selectedObj].forEach(f => data[f] = rec[f] || '');
    setFormData(data);
    setShowModal(true);
  };

  // Save create/update
  const handleSave = async () => {
    try {
      if (editing) {
        await axios.put(`${API}/api/records/${selectedObj}/${editing.Id}`, formData);
      } else {
        await axios.post(`${API}/api/records/${selectedObj}`, formData);
      }
      setShowModal(false);
      setRecords([]);
      setOffset(0);
      setDone(false);
      loadRecords(selectedObj, 0);
    } catch (err) {
      alert('Error: ' + (err.response?.data?.error || err.message));
    }
  };

  // Delete record
  const handleDelete = async (id) => {
    if (!window.confirm('Delete this record?')) return;
    try {
      await axios.delete(`${API}/api/records/${selectedObj}/${id}`);
      setRecords(prev => prev.filter(r => r.Id !== id));
    } catch (err) {
      alert('Error: ' + (err.response?.data?.error || err.message));
    }
  };

  if (!loggedIn) {
    return (
      <div style={{ textAlign: 'center', marginTop: '100px' }}>
        <h1>CloudVandana Salesforce CRUD</h1>
        <button onClick={() => window.location.href = `${API}/oauth/login`} style={{ padding: '12px 24px', fontSize: 16 }}>
          Login to Salesforce
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: 20 }}>
      <h1>Salesforce CRUD App</h1>
      <div style={{ marginBottom: 16 }}>
        <label>Select Object: </label>
        <select value={selectedObj} onChange={e => setSelectedObj(e.target.value)}>
          {OBJECTS.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        <button onClick={openCreate} style={{ marginLeft: 16 }}>+ Create</button>
      </div>

      <table border="1" cellPadding="8" style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            {FIELDS[selectedObj].map(f => <th key={f}>{f}</th>)}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {records.map(rec => (
            <tr key={rec.Id}>
              {FIELDS[selectedObj].map(f => <td key={f}>{rec[f]?.toString() || ''}</td>)}
              <td>
                <button onClick={() => openEdit(rec)}>Edit</button>
                <button onClick={() => handleDelete(rec.Id)} style={{ marginLeft: 8 }}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div ref={sentinelRef} style={{ height: 40 }} />
      {loading && <p>Loading...</p>}
      {done && <p>No more records.</p>}

      {showModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{ background: 'white', padding: 24, borderRadius: 8, minWidth: 320 }}>
            <h2>{editing ? 'Edit' : 'Create'} {selectedObj}</h2>
            {FIELDS[selectedObj].map(f => (
              <div key={f} style={{ marginBottom: 8 }}>
                <label>{f}: </label>
                <input
                  value={formData[f] || ''}
                  onChange={e => setFormData({ ...formData, [f]: e.target.value })}
                />
              </div>
            ))}
            <button onClick={handleSave}>Save</button>
            <button onClick={() => setShowModal(false)} style={{ marginLeft: 8 }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;