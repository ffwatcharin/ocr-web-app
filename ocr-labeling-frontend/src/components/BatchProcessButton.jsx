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
      console.log('Sending image paths to API:', imagePaths);
      
      // Show progress while sending request
      setProgress(10);
      
      const response = await api.post('/ocr/ocr/batch-process-images', imagePaths);
      console.log('API Response:', response.data);

      // Show progress while processing response
      setProgress(50);

      if (response.data && response.data.results) {
        console.log('Processing results:', response.data.results);
        
        // Show progress while handling results
        setProgress(90);
        
        if (onProcessComplete) {
          onProcessComplete(response.data.results);
        }
        
        setProgress(100);
      } else {
        console.error('No results in response:', response.data);
        setError('No results returned from server');
        setProgress(0);
      }
    } catch (err) {
      console.error('Error processing images:', err);
      console.error('Error response:', err.response?.data);
      console.error('Error status:', err.response?.status);
      const errorMessage = err.response?.data?.detail || err.message || 'An error occurred while processing images';
      setError(errorMessage);
      setProgress(0);
    } finally {
      setProcessing(false);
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

      {/* Progress Bar */}
      {processing && (
        <div className="mt-3">
          <div className="w-full bg-gray-200 rounded-full h-2.5">
            <div 
              className="bg-blue-600 h-2.5 rounded-full transition-all duration-300" 
              style={{ width: `${progress}%` }}
            ></div>
          </div>
          <p className="text-center text-sm text-gray-600 mt-1">
            Processing images... {progress}%
          </p>
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div className="mt-3 p-3 bg-red-100 border border-red-400 text-red-700 rounded">
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* Success Message */}
      {progress === 100 && !error && !processing && (
        <div className="mt-3 p-3 bg-green-100 border border-green-400 text-green-700 rounded">
          ✅ Successfully processed {images?.length || 0} images!
        </div>
      )}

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