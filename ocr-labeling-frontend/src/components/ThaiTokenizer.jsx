import React, { useState } from 'react';
import api from '../utils/api';

const ThaiTokenizer = () => {
  const [thaiText, setThaiText] = useState('');
  const [thaiTokens, setThaiTokens] = useState([]);
  const [thaiLoading, setThaiLoading] = useState(false);
  const [thaiError, setThaiError] = useState(null);

  const handleThaiTokenize = async () => {
    if (!thaiText.trim()) {
      setThaiError('Please enter text first');
      setThaiTokens([]);
      return;
    }
    setThaiLoading(true);
    setThaiError(null);
    setThaiTokens([]);
    try {
      const res = await api.post('/thai/tokenize', { text: thaiText });
      setThaiTokens(res.data?.tokens || []);
    } catch (e) {
      setThaiError(e?.response?.data?.detail || 'Tokenize failed');
    } finally {
      setThaiLoading(false);
    }
  };

  return (
    <div className="mt-6 p-3 border rounded bg-gray-50">
      <h3 className="font-semibold mb-2">Thai Tokenizer</h3>
      <textarea
        className="w-full border rounded p-2 mb-2"
        rows={3}
        value={thaiText}
        onChange={(e) => setThaiText(e.target.value)}
        placeholder="Enter Thai text here..."
      />
      <button
        onClick={handleThaiTokenize}
        disabled={thaiLoading || !thaiText.trim()}
        className="px-3 py-1.5 rounded bg-blue-600 text-white disabled:opacity-50 hover:bg-blue-700 transition-colors"
      >
        {thaiLoading ? 'Processing...' : 'Check'}
      </button>
      {thaiError && (
        <div className="text-red-600 text-sm mt-2">Error: {thaiError}</div>
      )}
      {thaiTokens.length > 0 && (
        <div className="mt-3">
          <div className="text-sm text-gray-600 mb-1">
            Results ({thaiTokens.length} tokens):
          </div>
          <div className="flex flex-wrap gap-2">
            {thaiTokens.map((t, i) => (
              <span key={i} className="px-2 py-1 rounded border bg-white">
                {t}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ThaiTokenizer;
