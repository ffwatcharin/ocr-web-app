import React, { useState } from 'react';
import { FaPlay, FaCheck, FaSpinner } from 'react-icons/fa';
import api from '../utils/api';

const BatchProcessButton = ({ images, onProcessComplete }) => {
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  // Thai tokenizer states (ย้ายเข้ามาใน component)
  const [thaiText, setThaiText] = useState('');
  const [thaiTokens, setThaiTokens] = useState([]);
  const [thaiLoading, setThaiLoading] = useState(false);
  const [thaiError, setThaiError] = useState(null);

  // === Thai Tokenizer handler ===
  const handleThaiTokenize = async () => {
    if (!thaiText.trim()) {
      setThaiError('พิมพ์ข้อความก่อนนะ');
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

  const processImages = async () => {
    if (!images || images.length === 0 || processing) return;

    setProcessing(true);
    setProgress(0);
    setError(null);

    try {
      const imagePaths = images.map((img) => img.path);
      const response = await api.post('/batch-process-images', imagePaths);

      if (response.data && response.data.results) {
        if (onProcessComplete) {
          onProcessComplete(response.data.results);
        }
      }
    } catch (err) {
      console.error('Error processing images:', err);
      setError('An error occurred while processing images');
    } finally {
      setProcessing(false);
      setProgress(100);
    }
  };

  return (
    <div className="mt-4">
      <button
        onClick={processImages}
        disabled={processing || !images || images.length === 0}
        className={`flex items-center justify-center px-4 py-2 rounded w-full ${
          processing || !images || images.length === 0
            ? 'bg-gray-300 cursor-not-allowed'
            : 'bg-green-600 hover:bg-green-700 text-white'
        }`}
      >
        {processing ? (
          <>
            <FaSpinner className="animate-spin mr-2" />
            Processing... {progress > 0 ? `${progress}%` : ''}
          </>
        ) : (
          <>
            {progress === 100 ? (
              <>
                <FaCheck className="mr-2" />
                Completed
              </>
            ) : (
              <>
                <FaPlay className="mr-2" />
                Process All Images
              </>
            )}
          </>
        )}
      </button>

      {/* Thai Tokenizer Panel */}
      <div className="mt-6 p-3 border rounded bg-gray-50">
        <h3 className="font-semibold mb-2">Thai Tokenizer</h3>
        <textarea
          className="w-full border rounded p-2 mb-2"
          rows={3}
          value={thaiText}
          onChange={(e) => setThaiText(e.target.value)}
        />
        <button
          onClick={handleThaiTokenize}
          disabled={thaiLoading || !thaiText.trim()}
          className="px-3 py-1.5 rounded bg-blue-600 text-white disabled:opacity-50"
        >
          {thaiLoading ? 'Checking…' : 'Check'}
        </button>
        {thaiError && (
          <div className="text-red-600 text-sm mt-2">Error: {thaiError}</div>
        )}
        {thaiTokens.length > 0 && (
          <div className="mt-3">
            <div className="text-sm text-gray-600 mb-1">
              ผลลัพธ์ ({thaiTokens.length} tokens):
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

      {error && (
        <div className="text-red-500 text-center mt-2">{error}</div>
      )}
    </div>
  );
};

export default BatchProcessButton;