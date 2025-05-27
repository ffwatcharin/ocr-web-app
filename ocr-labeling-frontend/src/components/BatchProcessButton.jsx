import React, { useState } from 'react';
import { FaPlay, FaCheck, FaSpinner } from 'react-icons/fa';
import api from '../utils/api';

const BatchProcessButton = ({ images, onProcessComplete }) => {
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  const processImages = async () => {
    if (!images || images.length === 0 || processing) return;

    setProcessing(true);
    setProgress(0);
    setError(null);

    try {
      // ส่งเฉพาะ path ของรูปภาพไปประมวลผล
      const imagePaths = images.map(img => img.path);
      
      const response = await api.post('/batch-process-images', imagePaths);
      
      if (response.data && response.data.results) {
        if (onProcessComplete) {
          onProcessComplete(response.data.results);
        }
      }
    } catch (err) {
      console.error('Error processing images:', err);
      setError('เกิดข้อผิดพลาดในการประมวลผลรูปภาพ');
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
            กำลังประมวลผล... {progress > 0 ? `${progress}%` : ''}
          </>
        ) : (
          <>
            {progress === 100 ? (
              <>
                <FaCheck className="mr-2" />
                เสร็จสิ้น
              </>
            ) : (
              <>
                <FaPlay className="mr-2" />
                ประมวลผลรูปภาพทั้งหมด
              </>
            )}
          </>
        )}
      </button>
      
      {error && (
        <div className="text-red-500 text-center mt-2">
          {error}
        </div>
      )}
    </div>
  );
};

export default BatchProcessButton;