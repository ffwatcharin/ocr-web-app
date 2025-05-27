import { useState } from 'react';
import api from '../utils/api';

const DatasetSplitter = ({ currentPath }) => {
  const [splitting, setSplitting] = useState(false);
  const [message, setMessage] = useState(null);
  const [stats, setStats] = useState(null);
  const [ratios, setRatios] = useState({
    train: 0.7,
    val: 0.15,
    test: 0.15
  });

  const handleRatioChange = (key, value) => {
    const newValue = parseFloat(value);
    if (isNaN(newValue) || newValue < 0) return;
    
    // Update the ratio
    const newRatios = { ...ratios, [key]: newValue };
    
    // Adjust other ratios to ensure sum is close to 1.0
    const sum = newRatios.train + newRatios.val + newRatios.test;
    
    setRatios(newRatios);
  };

  const splitDataset = async () => {
    if (!currentPath) {
      setMessage({ type: 'error', text: 'Please select a folder first' });
      return;
    }
    
    // Validate ratios
    const sum = ratios.train + ratios.val + ratios.test;
    if (sum < 0.99 || sum > 1.01) {
      setMessage({ type: 'error', text: 'Ratios must sum to 1.0' });
      return;
    }
    
    try {
      setSplitting(true);
      setMessage(null);
      
      const response = await api.post('/split-dataset', {
        root_folder: currentPath,
        train_ratio: ratios.train,
        val_ratio: ratios.val,
        test_ratio: ratios.test
      });
      
      setStats(response.data.stats);
      setMessage({ type: 'success', text: 'Dataset split successfully' });
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to split dataset' });
      console.error(err);
    } finally {
      setSplitting(false);
    }
  };

  return (
    <div>
      <p className="mb-4">Split labeled images into training, validation, and test sets.</p>
      
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <div>
          <label className="block text-sm font-medium mb-1">Training Set Ratio:</label>
          <input 
            type="number" 
            min="0" 
            max="1" 
            step="0.05" 
            value={ratios.train}
            onChange={(e) => handleRatioChange('train', e.target.value)}
            className="w-full p-2 border rounded"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Validation Set Ratio:</label>
          <input 
            type="number" 
            min="0" 
            max="1" 
            step="0.05" 
            value={ratios.val}
            onChange={(e) => handleRatioChange('val', e.target.value)}
            className="w-full p-2 border rounded"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Test Set Ratio:</label>
          <input 
            type="number" 
            min="0" 
            max="1" 
            step="0.05" 
            value={ratios.test}
            onChange={(e) => handleRatioChange('test', e.target.value)}
            className="w-full p-2 border rounded"
          />
        </div>
      </div>
      
      <div className="flex items-center mb-4">
        <div className="flex-1">
          <div className="bg-gray-200 h-4 rounded-full overflow-hidden">
            <div 
              className="bg-blue-500 h-full" 
              style={{ width: `${ratios.train * 100}%` }}
            ></div>
          </div>
          <div className="flex justify-between text-xs mt-1">
            <span>Train: {(ratios.train * 100).toFixed(0)}%</span>
            <span>Val: {(ratios.val * 100).toFixed(0)}%</span>
            <span>Test: {(ratios.test * 100).toFixed(0)}%</span>
          </div>
        </div>
        <div className="ml-4">
          <button 
            onClick={splitDataset}
            disabled={splitting || !currentPath}
            className={`px-4 py-2 rounded ${
              splitting || !currentPath ? 'bg-gray-300 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {splitting ? 'Splitting...' : 'Split Dataset'}
          </button>
        </div>
      </div>
      
      {message && (
        <div className={`p-3 rounded mb-4 ${
          message.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
        }`}>
          {message.text}
        </div>
      )}
      
      {stats && (
        <div className="bg-gray-50 p-4 rounded">
          <h3 className="font-bold mb-2">Split Results</h3>
          <div className="grid grid-cols-4 gap-4">
            <div className="p-3 bg-white rounded shadow">
              <div className="text-sm text-gray-500">Total Images</div>
              <div className="text-2xl font-bold">{stats.total}</div>
            </div>
            <div className="p-3 bg-blue-50 rounded shadow">
              <div className="text-sm text-gray-500">Training Set</div>
              <div className="text-2xl font-bold">{stats.train}</div>
            </div>
            <div className="p-3 bg-green-50 rounded shadow">
              <div className="text-sm text-gray-500">Validation Set</div>
              <div className="text-2xl font-bold">{stats.validation}</div>
            </div>
            <div className="p-3 bg-purple-50 rounded shadow">
              <div className="text-sm text-gray-500">Test Set</div>
              <div className="text-2xl font-bold">{stats.test}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DatasetSplitter;