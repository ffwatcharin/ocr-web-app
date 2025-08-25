import React, { useState, useRef, useEffect } from 'react';
import api from '../utils/api';

const CraftTester = () => {
  // State for model management
  const [uploadedModel, setUploadedModel] = useState(null);
  const [modelUploading, setModelUploading] = useState(false);
  const [modelError, setModelError] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [modelName, setModelName] = useState('');

  // State for image management
  const [selectedImages, setSelectedImages] = useState([]);
  const [imageUploading, setImageUploading] = useState(false);

  // State for detection results
  const [detectionResults, setDetectionResults] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [activeResultIndex, setActiveResultIndex] = useState(0);

  // State for model configuration
  const [modelConfig, setModelConfig] = useState({
    textThreshold: 0.7,
    linkThreshold: 0.4,
    lowText: 0.4,
    cuda: false,
    canvasSize: 1280,
    magRatio: 1.5
  });

  // State for messages
  const [message, setMessage] = useState(null);

  // State for image dimensions
  const [imageDimensions, setImageDimensions] = useState(null);

  // Refs
  const modelFileRef = useRef(null);
  const imageFileRef = useRef(null);

  // Handle model file upload with progress tracking
  const handleModelUpload = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;

    setModelUploading(true);
    setModelError(null);
    setMessage(null);
    setUploadProgress(0);

    try {
      const modelFile = files[0];
      
      // Validate file type (should be .pth or .pt for PyTorch models)
      if (!modelFile.name.toLowerCase().endsWith('.pth') && !modelFile.name.toLowerCase().endsWith('.pt')) {
        throw new Error('Please upload a valid PyTorch model file (.pth or .pt)');
      }
      
      // Validate custom model name if provided
      if (modelName.trim()) {
        const nameRegex = /^[a-zA-Z0-9\s\-_]+$/;
        if (!nameRegex.test(modelName.trim())) {
          throw new Error('Model name can only contain letters, numbers, spaces, hyphens, and underscores');
        }
        if (modelName.trim().length > 50) {
          throw new Error('Model name must be 50 characters or less');
        }
      }

      // Check file size
      const fileSizeMB = modelFile.size / (1024 * 1024);
      const fileSizeGB = fileSizeMB / 1024;
      
      if (modelFile.size > 1024 * 1024 * 1024) { // 1GB limit
        throw new Error(`File too large (${fileSizeGB.toFixed(2)}GB). Maximum size is 1GB`);
      }

      // Show file size info
      if (fileSizeMB > 100) {
        setMessage({ 
          type: 'info', 
          text: `Uploading large model file (${fileSizeGB > 1 ? fileSizeGB.toFixed(2) + 'GB' : fileSizeMB.toFixed(0) + 'MB'}). This may take several minutes...` 
        });
      }

      // Create FormData for upload
      const formData = new FormData();
      formData.append('file', modelFile);
      
      // Add custom model name if provided
      if (modelName.trim()) {
        formData.append('model_name', modelName.trim());
      }

      // Upload with progress tracking
      const response = await api.post('/craft/upload-model', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        },
        onUploadProgress: (progressEvent) => {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setUploadProgress(percentCompleted);
        },
        timeout: 600000 // 10 minutes timeout for large files
      });

      if (response.data.success) {
        setUploadedModel({
          name: response.data.model_info.custom_name || response.data.model_info.name,
          originalName: response.data.model_info.original_name,
          size: modelFile.size,
          size_mb: response.data.model_info.size_mb,
          uploadDate: new Date().toISOString(),
          type: 'CRAFT Text Detection',
          status: 'Ready',
          device: response.data.model_info.device,
          model_details: response.data.model_info.model_details
        });

        setMessage({ 
          type: 'success', 
          text: `Model uploaded successfully! (${response.data.model_info.size_mb}MB)` 
        });
      } else {
        throw new Error(response.data.message || 'Upload failed');
      }
      
      // Clear message after 5 seconds
      setTimeout(() => setMessage(null), 5000);

    } catch (error) {
      console.error('Model upload error:', error);
      let errorMessage = 'Upload failed';
      
      if (error.response?.status === 413) {
        errorMessage = 'File too large. Maximum size is 1GB';
      } else if (error.response?.status === 400) {
        errorMessage = error.response.data.detail || 'Invalid file';
      } else if (error.code === 'ECONNABORTED') {
        errorMessage = 'Upload timeout. Please try with a smaller file';
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      setModelError(errorMessage);
      setMessage({ type: 'error', text: errorMessage });
    } finally {
      setModelUploading(false);
      setUploadProgress(0);
      event.target.value = '';
    }
  };

  // Handle image upload
  const handleImageUpload = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;

    setImageUploading(true);
    setMessage(null);

    try {
      const imageFiles = files.filter(file => file.type.startsWith('image/'));
      
      if (imageFiles.length === 0) {
        throw new Error('Please select valid image files');
      }

      const newImages = imageFiles.map(file => ({
        file,
        name: file.name,
        preview: URL.createObjectURL(file),
        size: file.size,
        type: file.type,
        uploadDate: new Date().toISOString()
      }));

      setSelectedImages(prev => [...prev, ...newImages]);
      setMessage({ type: 'success', text: `Uploaded ${imageFiles.length} images successfully` });

      // Clear message after 3 seconds
      setTimeout(() => setMessage(null), 3000);

    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setImageUploading(false);
      event.target.value = '';
    }
  };

  // Remove image
  const removeImage = (index) => {
    setSelectedImages(prev => {
      const newImages = [...prev];
      URL.revokeObjectURL(newImages[index].preview);
      newImages.splice(index, 1);
      
      // Adjust active result index if needed
      if (index === activeResultIndex && newImages.length > 0) {
        setActiveResultIndex(0);
      } else if (index < activeResultIndex) {
        setActiveResultIndex(prev => prev - 1);
      } else if (newImages.length === 0) {
        setActiveResultIndex(-1);
        setDetectionResults([]);
      }
      
      return newImages;
    });
  };

  // Remove model
  const removeModel = async () => {
    try {
      const response = await api.delete('/craft/model');
      
      setUploadedModel(null);
      setModelError(null);
      setDetectionResults([]);
      setModelName('');
      
      const freedSpace = response.data.removed_files?.reduce((sum, file) => sum + file.size_mb, 0) || 0;
      setMessage({ 
        type: 'info', 
        text: `Model removed successfully${freedSpace > 0 ? ` (freed ${freedSpace.toFixed(1)}MB)` : ''}` 
      });
      
      setTimeout(() => setMessage(null), 3000);
    } catch (error) {
      setMessage({ type: 'error', text: 'Failed to remove model' });
      setTimeout(() => setMessage(null), 3000);
    }
  };

  // Process images with CRAFT model
  const processImages = async () => {
    if (!uploadedModel) {
      setMessage({ type: 'error', text: 'Please upload a CRAFT model first' });
      return;
    }

    if (selectedImages.length === 0) {
      setMessage({ type: 'error', text: 'Please upload images to process' });
      return;
    }

    setProcessing(true);
    setMessage(null);
    setDetectionResults([]);

    try {
      const results = [];
      
      for (let i = 0; i < selectedImages.length; i++) {
        const image = selectedImages[i];
        
        // Create FormData for real API call
        const formData = new FormData();
        formData.append('image', image.file);
        formData.append('text_threshold', modelConfig.textThreshold);
        formData.append('link_threshold', modelConfig.linkThreshold);
        formData.append('low_text', modelConfig.lowText);
        formData.append('canvas_size', modelConfig.canvasSize);
        formData.append('mag_ratio', modelConfig.magRatio);

        try {
          const response = await api.post('/craft/detect-single', formData, {
            timeout: 30000 // 30 seconds timeout per image
          });
          
          if (response.data.status === 'success') {
            results.push({
              imageName: image.name,
              imagePreview: image.preview,
              detections: response.data.detections,
              processingTime: response.data.processing_time,
              confidence: response.data.detections.reduce((sum, det) => sum + det.confidence, 0) / response.data.detections.length,
              status: 'success',
              deviceUsed: response.data.device_used,
              modelInfo: response.data.model_info
            });
          } else {
            // Fallback to mock data if detection fails
            results.push({
              imageName: image.name,
              imagePreview: image.preview,
              detections: generateMockDetections(),
              processingTime: Math.random() * 1000 + 500,
              confidence: Math.random() * 0.3 + 0.7,
              status: 'mock_fallback',
              error: 'CRAFT detection failed, showing mock data'
            });
          }
        } catch (detectionError) {
          console.error(`Error processing ${image.name}:`, detectionError);
          
          // Fallback to mock data
          results.push({
            imageName: image.name,
            imagePreview: image.preview,
            detections: generateMockDetections(),
            processingTime: Math.random() * 1000 + 500,
            confidence: Math.random() * 0.3 + 0.7,
            status: 'error_fallback',
            error: detectionError.response?.data?.detail || detectionError.message || 'Detection failed'
          });
        }
      }

      setDetectionResults(results);
      setActiveResultIndex(0);
      
      const successCount = results.filter(r => r.status === 'success').length;
      const mockCount = results.filter(r => r.status.includes('fallback')).length;
      
      if (successCount === results.length) {
        setMessage({ type: 'success', text: `Processed ${results.length} images successfully with CRAFT` });
      } else if (successCount > 0) {
        setMessage({ type: 'warning', text: `Processed ${successCount} images with CRAFT, ${mockCount} with fallback data` });
      } else {
        setMessage({ type: 'warning', text: `All ${results.length} images processed with fallback data due to detection errors` });
      }

      // Clear message after 5 seconds
      setTimeout(() => setMessage(null), 5000);

    } catch (error) {
      console.error('Batch processing error:', error);
      setMessage({ type: 'error', text: 'Error processing images with CRAFT model' });
    } finally {
      setProcessing(false);
    }
  };

  // Generate mock detection results for demonstration
  const generateMockDetections = () => {
    const numDetections = Math.floor(Math.random() * 8) + 3;
    const detections = [];
    
    // Use more realistic coordinates that match actual image dimensions
    const imageWidth = 800; // Assume standard width
    const imageHeight = 600; // Assume standard height
    
    for (let i = 0; i < numDetections; i++) {
      // Generate more realistic text region coordinates
      const margin = 20;
      const x = Math.random() * (imageWidth - 200) + margin;
      const y = Math.random() * (imageHeight - 100) + margin;
      const width = Math.random() * 150 + 80; // Text width
      const height = Math.random() * 40 + 25;  // Text height
      
      detections.push({
        id: i,
        bbox: [
          Math.round(x), 
          Math.round(y), 
          Math.round(x + width), 
          Math.round(y), 
          Math.round(x + width), 
          Math.round(y + height), 
          Math.round(x), 
          Math.round(y + height)
        ],
        confidence: Math.random() * 0.3 + 0.7,
        textRegion: true
      });
    }
    
    return detections;
  };

  // Export detection results
  const exportResults = () => {
    if (detectionResults.length === 0) {
      setMessage({ type: 'error', text: 'No results to export' });
      return;
    }

    try {
      const exportData = {
        modelInfo: {
          ...uploadedModel,
          displayName: uploadedModel.name,
          originalFileName: uploadedModel.originalName
        },
        config: modelConfig,
        results: detectionResults.map(result => ({
          imageName: result.imageName,
          detections: result.detections,
          processingTime: result.processingTime,
          confidence: result.confidence,
          status: result.status,
          deviceUsed: result.deviceUsed,
          modelInfo: result.modelInfo
        })),
        exportDate: new Date().toISOString()
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `craft_detection_results_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setMessage({ type: 'success', text: 'Results exported successfully' });
      setTimeout(() => setMessage(null), 3000);

    } catch (error) {
      setMessage({ type: 'error', text: 'Failed to export results' });
    }
  };

  // Format file size
  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  // Handle image selection and reset dimensions
  const selectActiveResult = (index) => {
    setActiveResultIndex(index);
    setImageDimensions(null);
  };

  // Add useEffect to handle window resize
  useEffect(() => {
    const handleResize = () => {
      if (imageDimensions) {
        setImageDimensions(null);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [imageDimensions]);

  return (
    <div className="bg-gray-50 min-h-screen">
      <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center">
            <div className="text-3xl text-blue-600 mr-3">🤖</div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">CRAFT Model Tester</h1>
              <p className="text-gray-600">Upload and test your CRAFT text detection models (up to 1GB)</p>
            </div>
          </div>
          
          {message && (
            <div className={`px-4 py-2 rounded-lg ${
              message.type === 'success' ? 'bg-green-100 text-green-800' :
              message.type === 'error' ? 'bg-red-100 text-red-800' :
              message.type === 'warning' ? 'bg-yellow-100 text-yellow-800' :
              'bg-blue-100 text-blue-800'
            }`}>
              {message.text}
            </div>
          )}
        </div>

        {/* Model Upload Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <div className="bg-gradient-to-br from-blue-50 to-indigo-50 p-6 rounded-lg border">
            <h2 className="text-lg font-semibold mb-4 flex items-center">
              <span className="mr-2 text-blue-600">⚙️</span>
              CRAFT Model (Max: 1GB)
            </h2>
            
            {!uploadedModel ? (
              <div className="text-center">
                <div className="border-2 border-dashed border-blue-300 rounded-lg p-8 hover:border-blue-400 transition-colors">
                  <div className="text-4xl text-blue-400 mx-auto mb-4">📤</div>
                  <p className="text-gray-600 mb-4">Upload your CRAFT model file (.pth or .pt)</p>
                  <p className="text-sm text-gray-500 mb-4">Maximum file size: 1GB</p>
                  
                  {/* Model Name Input */}
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Model Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={modelName}
                      onChange={(e) => setModelName(e.target.value)}
                      placeholder="Enter a custom name for your model"
                      className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={modelUploading}
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Leave empty to use original filename
                    </p>
                  </div>
                  
                  <button
                    onClick={() => modelFileRef.current?.click()}
                    disabled={modelUploading}
                    className={`px-6 py-2 rounded-lg flex items-center mx-auto ${
                      modelUploading 
                        ? 'bg-gray-300 cursor-not-allowed' 
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    {modelUploading ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
                        Uploading...
                      </>
                    ) : (
                      <>
                        <span className="mr-2">📤</span>
                        Select Model File
                      </>
                    )}
                  </button>
                  
                  {/* Upload Progress Bar */}
                  {modelUploading && (
                    <div className="mt-4">
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div 
                          className="bg-blue-600 h-2 rounded-full transition-all duration-300" 
                          style={{ width: `${uploadProgress}%` }}
                        ></div>
                      </div>
                      <p className="text-sm text-gray-600 mt-1">{uploadProgress}% uploaded</p>
                    </div>
                  )}
                  
                  <input
                    type="file"
                    ref={modelFileRef}
                    onChange={handleModelUpload}
                    accept=".pth,.pt"
                    className="hidden"
                  />
                </div>
                
                {modelError && (
                  <div className="mt-4 p-3 bg-red-100 border border-red-300 rounded-lg text-red-700 text-sm">
                    {modelError}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white p-4 rounded-lg border">
                <div className="flex justify-between items-start mb-3">
                  <div className="flex items-center">
                    <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center mr-3">
                      <span className="text-green-600">🤖</span>
                    </div>
                    <div>
                      <h3 className="font-medium text-gray-900">{uploadedModel.name}</h3>
                      <p className="text-sm text-gray-500">{uploadedModel.type}</p>
                      {uploadedModel.originalName && uploadedModel.originalName !== uploadedModel.name && (
                        <p className="text-xs text-gray-400">Original: {uploadedModel.originalName}</p>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={removeModel}
                    className="text-red-500 hover:text-red-700 p-1"
                    title="Remove model"
                  >
                    🗑️
                  </button>
                </div>
                
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-gray-500">Size:</span>
                    <span className="ml-2 font-medium">{uploadedModel.size_mb ? `${uploadedModel.size_mb}MB` : formatFileSize(uploadedModel.size)}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Status:</span>
                    <span className="ml-2 px-2 py-1 bg-green-100 text-green-800 rounded-full text-xs">
                      {uploadedModel.status}
                    </span>
                  </div>
                  {uploadedModel.device && (
                    <div className="col-span-2">
                      <span className="text-gray-500">Device:</span>
                      <span className="ml-2 font-medium">{uploadedModel.device}</span>
                    </div>
                  )}
                </div>
                
                {/* Model Details */}
                {uploadedModel.model_details && Object.keys(uploadedModel.model_details).length > 0 && (
                  <div className="mt-3 pt-3 border-t">
                    <details>
                      <summary className="text-sm font-medium cursor-pointer">Model Details</summary>
                      <div className="mt-2 text-xs text-gray-600">
                        {Object.entries(uploadedModel.model_details).map(([key, value]) => (
                          <div key={key}>
                            <span className="font-medium">{key}:</span> {String(value)}
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Model Configuration */}
          <div className="bg-gradient-to-br from-purple-50 to-pink-50 p-6 rounded-lg border">
            <h2 className="text-lg font-semibold mb-4 flex items-center">
              <span className="mr-2 text-purple-600">⚙️</span>
              Model Configuration
            </h2>
            
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Text Threshold
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={modelConfig.textThreshold}
                    onChange={(e) => setModelConfig(prev => ({
                      ...prev,
                      textThreshold: parseFloat(e.target.value)
                    }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Link Threshold
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={modelConfig.linkThreshold}
                    onChange={(e) => setModelConfig(prev => ({
                      ...prev,
                      linkThreshold: parseFloat(e.target.value)
                    }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  />
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Canvas Size
                  </label>
                  <select
                    value={modelConfig.canvasSize}
                    onChange={(e) => setModelConfig(prev => ({
                      ...prev,
                      canvasSize: parseInt(e.target.value)
                    }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  >
                    <option value={640}>640</option>
                    <option value={1280}>1280</option>
                    <option value={1920}>1920</option>
                    <option value={2560}>2560</option>
                  </select>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Mag Ratio
                  </label>
                  <input
                    type="number"
                    min="1.0"
                    max="3.0"
                    step="0.1"
                    value={modelConfig.magRatio}
                    onChange={(e) => setModelConfig(prev => ({
                      ...prev,
                      magRatio: parseFloat(e.target.value)
                    }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  />
                </div>
              </div>
              
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="cuda"
                  checked={modelConfig.cuda}
                  onChange={(e) => setModelConfig(prev => ({
                    ...prev,
                    cuda: e.target.checked
                  }))}
                  className="h-4 w-4 text-purple-600 focus:ring-purple-500 border-gray-300 rounded"
                />
                <label htmlFor="cuda" className="ml-2 block text-sm text-gray-700">
                  Use CUDA (GPU acceleration)
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Image Upload Section */}
        <div className="bg-gradient-to-br from-green-50 to-teal-50 p-6 rounded-lg border mb-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-semibold flex items-center">
              <span className="mr-2 text-green-600">🖼️</span>
              Test Images ({selectedImages.length})
            </h2>
            
            <div className="flex space-x-3">
              <button
                onClick={() => imageFileRef.current?.click()}
                disabled={imageUploading}
                className={`px-4 py-2 rounded-lg flex items-center ${
                  imageUploading 
                    ? 'bg-gray-300 cursor-not-allowed' 
                    : 'bg-green-600 hover:bg-green-700 text-white'
                }`}
              >
                {imageUploading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
                    Uploading...
                  </>
                ) : (
                  <>
                    <span className="mr-2">📤</span>
                    Add Images
                  </>
                )}
              </button>
              
              <button
                onClick={processImages}
                disabled={!uploadedModel || selectedImages.length === 0 || processing}
                className={`px-6 py-2 rounded-lg flex items-center ${
                  !uploadedModel || selectedImages.length === 0 || processing
                    ? 'bg-gray-300 cursor-not-allowed'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {processing ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
                    Processing...
                  </>
                ) : (
                  <>
                    <span className="mr-2">▶️</span>
                    Run Detection
                  </>
                )}
              </button>
            </div>
            
            <input
              type="file"
              ref={imageFileRef}
              onChange={handleImageUpload}
              accept="image/*"
              multiple
              className="hidden"
            />
          </div>
          
          {selectedImages.length === 0 ? (
            <div className="text-center py-8 border-2 border-dashed border-green-300 rounded-lg">
              <div className="text-4xl text-green-400 mx-auto mb-4">🖼️</div>
              <p className="text-gray-600">No images uploaded yet</p>
              <p className="text-sm text-gray-500">Upload images to test your CRAFT model</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {selectedImages.map((image, index) => (
                <div key={index} className="relative bg-white p-2 rounded-lg border">
                  <div className="relative mb-2">
                    <img
                      src={image.preview}
                      alt={image.name}
                      className="w-full h-20 object-cover rounded"
                    />
                    <button
                      onClick={() => removeImage(index)}
                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-red-600"
                    >
                      ×
                    </button>
                  </div>
                  <div className="text-xs">
                    <div className="truncate font-medium" title={image.name}>
                      {image.name}
                    </div>
                    <div className="text-gray-500">
                      {formatFileSize(image.size)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Detection Results */}
        {detectionResults.length > 0 && (
          <div className="bg-gradient-to-br from-yellow-50 to-orange-50 p-6 rounded-lg border">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold flex items-center">
                <span className="mr-2 text-yellow-600">🔍</span>
                Detection Results
              </h2>
              
              <button
                onClick={exportResults}
                className="px-4 py-2 bg-yellow-600 hover:bg-yellow-700 text-white rounded-lg flex items-center"
              >
                <span className="mr-2">💾</span>
                Export Results
              </button>
            </div>
            
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
              {/* Results List */}
              <div className="lg:col-span-1">
                <h3 className="font-medium mb-3">Processed Images</h3>
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {detectionResults.map((result, index) => (
                    <div
                      key={index}
                      onClick={() => selectActiveResult(index)}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                        activeResultIndex === index 
                          ? 'bg-yellow-100 border-yellow-400' 
                          : 'bg-white hover:bg-yellow-50'
                      }`}
                    >
                      <div className="flex items-center">
                        <img
                          src={result.imagePreview}
                          alt={result.imageName}
                          className="w-12 h-12 object-cover rounded mr-3"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate" title={result.imageName}>
                            {result.imageName}
                          </div>
                          <div className="text-xs text-gray-500">
                            {result.detections.length} detections
                          </div>
                          <div className="text-xs text-gray-500">
                            {result.processingTime.toFixed(0)}ms
                          </div>
                          <div className={`text-xs px-1 rounded ${
                            result.status === 'success' ? 'bg-green-100 text-green-700' :
                            result.status.includes('fallback') ? 'bg-yellow-100 text-yellow-700' :
                            'bg-red-100 text-red-700'
                          }`}>
                            {result.status === 'success' ? 'CRAFT' : 
                             result.status.includes('fallback') ? 'Mock' : 'Error'}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              
              {/* Active Result Display */}
              <div className="lg:col-span-3">
                {activeResultIndex >= 0 && detectionResults[activeResultIndex] && (
                  <div className="bg-white p-4 rounded-lg border">
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="font-medium">{detectionResults[activeResultIndex].imageName}</h3>
                      <div className="flex space-x-4 text-sm">
                        <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded">
                          {detectionResults[activeResultIndex].detections.length} detections
                        </span>
                        <span className="px-2 py-1 bg-green-100 text-green-800 rounded">
                          {(detectionResults[activeResultIndex].confidence * 100).toFixed(1)}% avg confidence
                        </span>
                        <span className="px-2 py-1 bg-purple-100 text-purple-800 rounded">
                          {detectionResults[activeResultIndex].processingTime.toFixed(0)}ms
                        </span>
                        <span className={`px-2 py-1 rounded text-xs ${
                          detectionResults[activeResultIndex].status === 'success' ? 'bg-green-100 text-green-800' :
                          detectionResults[activeResultIndex].status.includes('fallback') ? 'bg-yellow-100 text-yellow-800' :
                          'bg-red-100 text-red-800'
                        }`}>
                          {detectionResults[activeResultIndex].status === 'success' ? 'CRAFT Detection' :
                           detectionResults[activeResultIndex].status.includes('fallback') ? 'Mock Data' :
                           'Detection Error'}
                        </span>
                      </div>
                    </div>
                    
                    {detectionResults[activeResultIndex].error && (
                      <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                        <p className="text-red-800 text-sm">
                          <strong>Error:</strong> {detectionResults[activeResultIndex].error}
                        </p>
                      </div>
                    )}
                    
                    <div className="relative">
                      <img
                        src={detectionResults[activeResultIndex].imagePreview}
                        alt={detectionResults[activeResultIndex].imageName}
                        className="w-full max-h-96 object-contain border rounded"
                        onLoad={(e) => {
                          const img = e.target;
                          setImageDimensions({
                            width: img.naturalWidth,
                            height: img.naturalHeight,
                            displayWidth: img.clientWidth,
                            displayHeight: img.clientHeight
                          });
                        }}
                      />
                      
                      {imageDimensions && (
                        <div className="absolute inset-0 pointer-events-none">
                          {detectionResults[activeResultIndex].detections.map((detection, idx) => {
                            const imgAspect = imageDimensions.width / imageDimensions.height;
                            const containerAspect = imageDimensions.displayWidth / imageDimensions.displayHeight;
                            
                            let actualWidth, actualHeight, offsetX, offsetY;
                            
                            if (imgAspect > containerAspect) {
                              actualWidth = imageDimensions.displayWidth;
                              actualHeight = imageDimensions.displayWidth / imgAspect;
                              offsetX = 0;
                              offsetY = (imageDimensions.displayHeight - actualHeight) / 2;
                            } else {
                              actualHeight = imageDimensions.displayHeight;
                              actualWidth = imageDimensions.displayHeight * imgAspect;
                              offsetY = 0;
                              offsetX = (imageDimensions.displayWidth - actualWidth) / 2;
                            }
                            
                            const finalScaleX = actualWidth / imageDimensions.width;
                            const finalScaleY = actualHeight / imageDimensions.height;
                            
                            const x1 = detection.bbox[0] * finalScaleX + offsetX;
                            const y1 = detection.bbox[1] * finalScaleY + offsetY;
                            const x2 = detection.bbox[2] * finalScaleX + offsetX;
                            const y2 = detection.bbox[5] * finalScaleY + offsetY;
                            
                            const boxWidth = x2 - x1;
                            const boxHeight = y2 - y1;
                            
                            return (
                              <div
                                key={idx}
                                className="absolute border-2 border-red-500 bg-red-500 bg-opacity-20"
                                style={{
                                  left: `${x1}px`,
                                  top: `${y1}px`,
                                  width: `${boxWidth}px`,
                                  height: `${boxHeight}px`,
                                }}
                              >
                                <div className="absolute -top-6 left-0 bg-red-500 text-white text-xs px-1 rounded whitespace-nowrap">
                                  {(detection.confidence * 100).toFixed(0)}%
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    
                    {/* Detection Details */}
                    <div className="mt-4">
                      <h4 className="font-medium mb-2">Detection Details</h4>
                      <div className="max-h-32 overflow-y-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-gray-50">
                              <th className="text-left p-2">ID</th>
                              <th className="text-left p-2">Confidence</th>
                              <th className="text-left p-2">Bounding Box</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detectionResults[activeResultIndex].detections.map((detection, idx) => (
                              <tr key={idx} className="border-t">
                                <td className="p-2">{detection.id + 1}</td>
                                <td className="p-2">{(detection.confidence * 100).toFixed(1)}%</td>
                                <td className="p-2 font-mono text-xs">
                                  [{detection.bbox.map(coord => Math.round(coord)).join(', ')}]
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    
                    {detectionResults[activeResultIndex].deviceUsed && (
                      <div className="mt-4 p-3 bg-gray-50 rounded-lg">
                        <h5 className="text-sm font-medium mb-1">Processing Information</h5>
                        <div className="text-xs text-gray-600">
                          <div>Device: {detectionResults[activeResultIndex].deviceUsed}</div>
                          <div>Model: {uploadedModel.name}</div>
                          {detectionResults[activeResultIndex].modelInfo && (
                            <div>Architecture: {detectionResults[activeResultIndex].modelInfo.model_architecture || 'CRAFT'}</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CraftTester;