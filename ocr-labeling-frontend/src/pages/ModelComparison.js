import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';

const API_BASE_URL = 'http://localhost:8000';

const ModelComparison = () => {
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);

  // Model selection states
  const [useBest, setUseBest] = useState(false);
  const [useHorizontal, setUseHorizontal] = useState(false);
  const [useVertical, setUseVertical] = useState(false);
  const [useEasyOCR, setUseEasyOCR] = useState(false);

  // Parameter states
  const [textThreshold, setTextThreshold] = useState(0.65);
  const [linkThreshold, setLinkThreshold] = useState(0.2);
  const [lowText, setLowText] = useState(0.6);
  const [canvasSize, setCanvasSize] = useState(2560);
  const [magRatio, setMagRatio] = useState(1.8);
  const [addMargin, setAddMargin] = useState(0.4);

  const [availableModels, setAvailableModels] = useState([]);

  useEffect(() => {
    fetchAvailableModels();
  }, []);

  const fetchAvailableModels = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/model-comparison/available-models`);
      if (response.data.success) {
        setAvailableModels(response.data.models);
      }
    } catch (err) {
      console.error('Error fetching available models:', err);
    }
  };

  const handleImageSelect = (e) => {
    const file = e.target.files[0];
    if (file) {
      setSelectedImage(file);
      setError(null);
      setResults(null);

      // Create preview
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCompare = async () => {
    if (!selectedImage) {
      setError('Please select an image first');
      return;
    }

    if (!useBest && !useHorizontal && !useVertical && !useEasyOCR) {
      setError('Please select at least one model to compare');
      return;
    }

    setIsProcessing(true);
    setError(null);
    setResults(null);

    try {
      const formData = new FormData();
      formData.append('image', selectedImage);
      formData.append('use_best', useBest);
      formData.append('use_horizontal', useHorizontal);
      formData.append('use_vertical', useVertical);
      formData.append('use_easyocr', useEasyOCR);
      formData.append('use_tesseract', false);
      formData.append('text_threshold', textThreshold);
      formData.append('link_threshold', linkThreshold);
      formData.append('low_text', lowText);
      formData.append('canvas_size', canvasSize);
      formData.append('mag_ratio', magRatio);
      formData.append('add_margin', addMargin);

      const response = await axios.post(
        `${API_BASE_URL}/model-comparison/compare`,
        formData,
        {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        }
      );

      if (response.data.success) {
        setResults(response.data);
      } else {
        setError('Failed to process image');
      }
    } catch (err) {
      console.error('Error comparing models:', err);
      setError(err.response?.data?.detail || 'An error occurred while comparing models');
    } finally {
      setIsProcessing(false);
    }
  };

  const drawBoundingBoxes = (imageData, detections, color) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');

        ctx.drawImage(img, 0, 0);

        // Draw bounding boxes
        detections.forEach((detection) => {
          const bbox = detection.bbox;

          // Ensure we have 8 coordinates (4 points)
          if (bbox && bbox.length === 8) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            // Draw polygon connecting all 4 points
            ctx.moveTo(bbox[0], bbox[1]);  // Point 1
            ctx.lineTo(bbox[2], bbox[3]);  // Point 2
            ctx.lineTo(bbox[4], bbox[5]);  // Point 3
            ctx.lineTo(bbox[6], bbox[7]);  // Point 4
            ctx.closePath();               // Back to Point 1
            ctx.stroke();

            // ไม่แสดงเปอร์เซ็นต์ความมั่นใจ (ถูกลบออก)
          }
        });

        resolve(canvas.toDataURL());
      };
      img.src = imageData;
    });
  };

  const ModelResult = ({ modelName, result, color }) => {
    const [visualizedImage, setVisualizedImage] = useState(null);

    useEffect(() => {
      if (results?.image && result?.detections) {
        drawBoundingBoxes(results.image, result.detections, color).then(setVisualizedImage);
      }
    }, [result, color]);

    if (!result) return null;

    return (
      <div className="border rounded-lg p-4 bg-white shadow-sm">
        <h3 className="text-xl font-semibold mb-3" style={{ color }}>
          {modelName}
        </h3>

        {result.status === 'error' ? (
          <div className="bg-red-50 text-red-600 p-4 rounded">
            <p className="font-semibold">Error:</p>
            <p className="text-sm">{result.error}</p>
          </div>
        ) : (
          <>
            <div className="mb-4">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="bg-gray-50 p-2 rounded">
                  <span className="font-semibold">Detections:</span>{' '}
                  {result.total_detections}
                </div>
                <div className="bg-gray-50 p-2 rounded">
                  <span className="font-semibold">Avg Confidence:</span>{' '}
                  {(result.average_confidence * 100).toFixed(2)}%
                </div>
                <div className="bg-gray-50 p-2 rounded col-span-2">
                  <span className="font-semibold">Processing Time:</span>{' '}
                  {result.processing_time.toFixed(2)}s
                </div>
              </div>
            </div>

            {visualizedImage && (
              <div className="mb-4">
                <h4 className="text-sm font-semibold mb-2">Detected Regions:</h4>
                <img
                  src={visualizedImage}
                  alt={`${modelName} detections`}
                  className="w-full border rounded"
                />
              </div>
            )}

            <div className="bg-gray-50 p-3 rounded max-h-48 overflow-y-auto">
              <h4 className="text-sm font-semibold mb-2">Extracted Text:</h4>
              <pre className="text-xs whitespace-pre-wrap font-mono">
                {result.extracted_text || 'No text detected'}
              </pre>
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-lg shadow-md p-6 mb-6">
        <h1 className="text-3xl font-bold mb-2">OCR Model Comparison</h1>
        <p className="text-gray-600 mb-6">
          Compare different CRAFT models with customizable parameters
        </p>

        {/* Image Upload Section */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Select Image
          </label>
          <div className="flex items-center gap-4">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleImageSelect}
              accept="image/*"
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition"
            >
              Choose Image
            </button>
            {selectedImage && (
              <span className="text-sm text-gray-600">{selectedImage.name}</span>
            )}
          </div>
        </div>

        {imagePreview && (
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Image Preview
            </label>
            <img
              src={imagePreview}
              alt="Preview"
              className="max-w-md border rounded shadow-sm"
            />
          </div>
        )}

        {/* Model Selection */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-3">
            Select Models to Compare (Choose up to 4 models)
          </label>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center space-x-2 px-3 py-2 border rounded-lg hover:bg-gray-50 cursor-pointer">
              <input
                type="checkbox"
                checked={useBest}
                onChange={(e) => setUseBest(e.target.checked)}
                className="w-4 h-4"
              />
              <span>CRAFT Best</span>
            </label>
            <label className="flex items-center space-x-2 px-3 py-2 border rounded-lg hover:bg-gray-50 cursor-pointer">
              <input
                type="checkbox"
                checked={useHorizontal}
                onChange={(e) => setUseHorizontal(e.target.checked)}
                className="w-4 h-4"
              />
              <span>CRAFT Horizontal</span>
            </label>
            <label className="flex items-center space-x-2 px-3 py-2 border rounded-lg hover:bg-gray-50 cursor-pointer">
              <input
                type="checkbox"
                checked={useVertical}
                onChange={(e) => setUseVertical(e.target.checked)}
                className="w-4 h-4"
              />
              <span>CRAFT Vertical</span>
            </label>
            <label className="flex items-center space-x-2 px-3 py-2 border rounded-lg hover:bg-gray-50 cursor-pointer">
              <input
                type="checkbox"
                checked={useEasyOCR}
                onChange={(e) => setUseEasyOCR(e.target.checked)}
                className="w-4 h-4"
              />
              <span>EasyOCR</span>
            </label>
          </div>
          <p className="text-sm text-gray-500 mt-2">
            Select the models you want to compare. CRAFT models use custom detection + EasyOCR recognition, while EasyOCR uses built-in detection and recognition.
          </p>
        </div>

        {/* Parameters Section */}
        <div className="mb-6 border-t pt-6">
          <h3 className="text-lg font-semibold mb-4">Detection Parameters</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Text Threshold: {textThreshold}
              </label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={textThreshold}
                onChange={(e) => setTextThreshold(parseFloat(e.target.value))}
                className="w-full"
              />
              <p className="text-xs text-gray-500 mt-1">
                Confidence threshold for text detection
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Link Threshold: {linkThreshold}
              </label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={linkThreshold}
                onChange={(e) => setLinkThreshold(parseFloat(e.target.value))}
                className="w-full"
              />
              <p className="text-xs text-gray-500 mt-1">
                Threshold for linking text regions
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Low Text: {lowText}
              </label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={lowText}
                onChange={(e) => setLowText(parseFloat(e.target.value))}
                className="w-full"
              />
              <p className="text-xs text-gray-500 mt-1">
                Threshold for low confidence text
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Canvas Size: {canvasSize}
              </label>
              <input
                type="range"
                min="1280"
                max="5120"
                step="128"
                value={canvasSize}
                onChange={(e) => setCanvasSize(parseInt(e.target.value))}
                className="w-full"
              />
              <p className="text-xs text-gray-500 mt-1">
                Maximum image dimension for processing
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Magnification Ratio: {magRatio}
              </label>
              <input
                type="range"
                min="1.0"
                max="3.0"
                step="0.1"
                value={magRatio}
                onChange={(e) => setMagRatio(parseFloat(e.target.value))}
                className="w-full"
              />
              <p className="text-xs text-gray-500 mt-1">
                Image magnification factor
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Add Margin: {addMargin}
              </label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={addMargin}
                onChange={(e) => setAddMargin(parseFloat(e.target.value))}
                className="w-full"
              />
              <p className="text-xs text-gray-500 mt-1">
                Margin to add around detected text
              </p>
            </div>
          </div>
        </div>

        {/* Compare Button */}
        <button
          onClick={handleCompare}
          disabled={isProcessing || !selectedImage}
          className={`w-full py-3 rounded-lg font-semibold text-white transition ${
            isProcessing || !selectedImage
              ? 'bg-gray-400 cursor-not-allowed'
              : 'bg-green-500 hover:bg-green-600'
          }`}
        >
          {isProcessing ? 'Processing...' : 'Compare Models'}
        </button>

        {error && (
          <div className="mt-4 bg-red-50 text-red-600 p-4 rounded-lg">
            {error}
          </div>
        )}
      </div>

      {/* Results Section */}
      {results && (
        <div className="space-y-6">
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-2xl font-bold mb-4">Comparison Results</h2>
            <div className="bg-gray-50 p-4 rounded mb-4">
              <h3 className="font-semibold mb-2">Parameters Used:</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-sm">
                <div>Text Threshold: {results.parameters.text_threshold}</div>
                <div>Link Threshold: {results.parameters.link_threshold}</div>
                <div>Low Text: {results.parameters.low_text}</div>
                <div>Canvas Size: {results.parameters.canvas_size}</div>
                <div>Mag Ratio: {results.parameters.mag_ratio}</div>
                <div>Add Margin: {results.parameters.add_margin}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {results.results.best && (
              <ModelResult
                modelName="CRAFT Best"
                result={results.results.best}
                color="#10b981"
              />
            )}
            {results.results.horizontal && (
              <ModelResult
                modelName="CRAFT Horizontal"
                result={results.results.horizontal}
                color="#3b82f6"
              />
            )}
            {results.results.vertical && (
              <ModelResult
                modelName="CRAFT Vertical"
                result={results.results.vertical}
                color="#f59e0b"
              />
            )}
            {results.results.easyocr && (
              <ModelResult
                modelName="EasyOCR"
                result={results.results.easyocr}
                color="#8b5cf6"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ModelComparison;