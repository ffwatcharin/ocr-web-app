import { useState, useRef, useEffect } from 'react';
import api from '../utils/api';
import { FaUpload, FaPlay, FaEdit, FaSave, FaChartBar, FaRegFilePdf, FaImage } from 'react-icons/fa';

const OCRRun = () => {
  // State for managing images and results
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [ocrResults, setOcrResults] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState(null);
  const [selectedModels, setSelectedModels] = useState(['easyocr']); // Default to EasyOCR
  const [showGroundTruth, setShowGroundTruth] = useState(false); // Ground Truth display state
  const [groundTruthFiles, setGroundTruthFiles] = useState([]);
  const [activeResultIndex, setActiveResultIndex] = useState(0); // Set default to 0 to show first result
  const [editMode, setEditMode] = useState(false);
  const [editedText, setEditedText] = useState('');
  const [activeModelTab, setActiveModelTab] = useState('');
  const [showMetricsDetails, setShowMetricsDetails] = useState(false);
  
  // Refs
  const fileInputRef = useRef(null);
  const groundTruthInputRef = useRef(null);
  const resultsContainerRef = useRef(null);
  
  // Supported models list (EasyOCR and Tesseract only)
  const availableModels = [
    { id: 'easyocr', name: 'EasyOCR' },
    { id: 'tesseract', name: 'Tesseract OCR' }
  ];
  
  // Function to check Ground Truth
  const hasMatchingGroundTruth = (imageFileName, groundTruthFiles) => {
    // Check if imageFileName is not undefined and is a string
    if (!imageFileName || typeof imageFileName !== 'string') {
      return false;
    }

    // Check if groundTruthFiles has value and is an array
    if (!groundTruthFiles || !Array.isArray(groundTruthFiles)) {
      return false;
    }

    // Find the last dot position to separate file extension
    const lastDotIndex = imageFileName.lastIndexOf('.');
    
    // If no dot found, use the whole filename
    const imageBaseName = lastDotIndex !== -1 ? 
      imageFileName.substring(0, lastDotIndex) : 
      imageFileName;

    // Check if there's a Ground Truth file matching the image filename
    return groundTruthFiles.some(file => {
      // Check if file.name has value and is a string
      if (!file.name || typeof file.name !== 'string') {
        return false;
      }
      
      // Find the last dot position in Ground Truth filename
      const gtLastDotIndex = file.name.lastIndexOf('.');
      
      // If no dot found, use the whole filename
      const gtBaseName = gtLastDotIndex !== -1 ? 
        file.name.substring(0, gtLastDotIndex) : 
        file.name;
        
      // Compare base names of image file and Ground Truth file
      return imageBaseName === gtBaseName;
    });
  };

  // Function to find matching Ground Truth file for image filename
  const findMatchingGroundTruthFile = (imageFileName, groundTruthFiles) => {
    // Check if imageFileName is not undefined and is a string
    if (!imageFileName || typeof imageFileName !== 'string') {
      return null;
    }

    // Check if groundTruthFiles has value and is an array
    if (!groundTruthFiles || !Array.isArray(groundTruthFiles)) {
      return null;
    }

    // Find the last dot position to separate file extension
    const lastDotIndex = imageFileName.lastIndexOf('.');
    
    // If no dot found, use the whole filename
    const imageBaseName = lastDotIndex !== -1 ? 
      imageFileName.substring(0, lastDotIndex) : 
      imageFileName;

    // Find Ground Truth file that matches the image filename
    return groundTruthFiles.find(file => {
      // Check if file.name has value and is a string
      if (!file.name || typeof file.name !== 'string') {
        return false;
      }
      
      // Find the last dot position in Ground Truth filename
      const gtLastDotIndex = file.name.lastIndexOf('.');
      
      // If no dot found, use the whole filename
      const gtBaseName = gtLastDotIndex !== -1 ? 
        file.name.substring(0, gtLastDotIndex) : 
        file.name;
        
      // Compare base names of image file and Ground Truth file
      return imageBaseName === gtBaseName;
    });
  };
  
  // Function to open file dialog
  const handleFileSelect = () => {
    fileInputRef.current.click();
  };
  
  // Function to open file dialog for Ground Truth
  const handleGroundTruthSelect = () => {
    groundTruthInputRef.current.click();
  };
  
  // Function to handle selected files
  const handleFilesChange = (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    
    // Check that they are image files only
    const imageFiles = files.filter(file => file.type.startsWith('image/'));
    
    // Preview images
    const newSelectedFiles = imageFiles.map(file => ({
      file,
      name: file.name,
      preview: URL.createObjectURL(file),
      size: file.size,
      type: file.type
    }));
    
    setSelectedFiles(prev => [...prev, ...newSelectedFiles]);
    event.target.value = '';
  };
  
  // Function to handle selected Ground Truth files
  const handleGroundTruthFilesChange = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    
    // Check that they are .txt files only
    const txtFiles = files.filter(file => file.name.toLowerCase().endsWith('.txt'));
    
    if (txtFiles.length === 0) {
      setMessage({ type: 'error', text: 'Please select .txt files only' });
      return;
    }
    
    setMessage({ type: 'info', text: 'Uploading Ground Truth files...' });
    
    try {
      // Upload Ground Truth files one by one
      const uploadedFiles = [];
      
      for (const file of txtFiles) {
        const formData = new FormData();
        formData.append('file', file);
        
        const response = await api.post('/upload-ground-truth', formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        });
        
        // Store data received from API
        uploadedFiles.push({
          name: response.data.file_name,
          path: response.data.file_path,
          content: response.data.content
        });
      }
      
      setGroundTruthFiles(uploadedFiles);
      setShowGroundTruth(true);
      setMessage({ type: 'success', text: `Successfully uploaded ${uploadedFiles.length} Ground Truth files` });
      
      // Clear notification after 3 seconds
      setTimeout(() => {
        setMessage(null);
      }, 3000);
      
    } catch (error) {
      console.error('Error uploading ground truth files:', error);
      setMessage({ type: 'error', text: 'Error uploading Ground Truth files' });
    }
    
    // Reset input file value
    event.target.value = '';
  };
  
  // Function to remove selected image
  const removeFile = (index) => {
    setSelectedFiles(prev => {
      const newFiles = [...prev];
      // Return URL object to reduce memory leaks
      URL.revokeObjectURL(newFiles[index].preview);
      newFiles.splice(index, 1);
      
      // If removing currently displayed image, change to show first image
      if (index === activeResultIndex && newFiles.length > 0) {
        setActiveResultIndex(0);
      } else if (index < activeResultIndex) {
        // If removing image before currently displayed one, adjust index down
        setActiveResultIndex(prev => prev - 1);
      } else if (newFiles.length === 0) {
        // If no images left
        setActiveResultIndex(-1);
      }
      
      return newFiles;
    });
  };
  
  // Function to toggle model selection
  const toggleModelSelection = (modelId) => {
    setSelectedModels(prev => {
      if (prev.includes(modelId)) {
        return prev.filter(id => id !== modelId);
      } else {
        return [...prev, modelId];
      }
    });
  };
  
  // Function to select image from sidebar
  const selectResult = (index) => {
    setActiveResultIndex(index);
    
    if (resultsContainerRef.current) {
      // Scroll to selected result
      resultsContainerRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };
  
  // Function to update metrics when changing model tab
  const updateActiveMetrics = (modelId) => {
    if (activeResultIndex >= 0 && ocrResults[activeResultIndex]) {
      const updatedResults = [...ocrResults];
      const currentResult = updatedResults[activeResultIndex];
      
      if (currentResult.ocrData.metrics && currentResult.ocrData.metrics[modelId]) {
        currentResult.metrics = {
          cer: currentResult.ocrData.metrics[modelId]?.cer || 'N/A',
          wer: currentResult.ocrData.metrics[modelId]?.wer || 'N/A',
          iou: currentResult.ocrData.metrics[modelId]?.iou || 'N/A',
          runtime: currentResult.ocrData.metrics[modelId]?.runtime || 'N/A'
        };
        
        setOcrResults(updatedResults);
      }
    }
  };
  
  // Function to process OCR
  const processOCR = async () => {
    if (selectedFiles.length === 0) {
      setMessage({ type: 'error', text: 'Please select at least 1 image' });
      return;
    }
    
    if (selectedModels.length === 0) {
      setMessage({ type: 'error', text: 'Please select at least 1 OCR model' });
      return;
    }
    
    setProcessing(true);
    setMessage(null);
    setOcrResults([]);
    
    // Set activeModelTab before processing
    if (!activeModelTab && selectedModels.length > 0) {
      setActiveModelTab(selectedModels[0]);
    }
    
    try {
      // Send images for processing one by one
      const results = [];
      
      for (const fileData of selectedFiles) {
        const formData = new FormData();
        formData.append('image', fileData.file);
        formData.append('models', JSON.stringify(selectedModels));
        
        // Check for matching Ground Truth
        let hasGroundTruth = false;
        let groundTruthContent = '';
        
        if (showGroundTruth && groundTruthFiles.length > 0) {
          const matchingGT = findMatchingGroundTruthFile(fileData.name, groundTruthFiles);
          if (matchingGT) {
            hasGroundTruth = true;
            groundTruthContent = matchingGT.content;
            formData.append('ground_truth', groundTruthContent);
          } else {
            console.log('No matching Ground Truth found for:', fileData.name);
          }
        }
        
        const response = await api.post('/ocr-process', formData);
        
        // Check if metrics exist
        if (!response.data.metrics && hasGroundTruth) {
          console.error('No metrics returned despite having Ground Truth!');
          setMessage({ 
            type: 'warning', 
            text: `No CER/WER calculation found for ${fileData.name} - check Ground Truth format` 
          });
        }
        
        // Check calculated CER/WER
        if (response.data.metrics) {
          selectedModels.forEach(modelId => {
            const metrics = response.data.metrics[modelId];
            if (metrics) {
              // Check for unusual values
              if (metrics.cer > 1) {
                console.warn(`Unusual CER value for ${modelId}:`, metrics.cer);
              }
              if (metrics.wer > 1) {
                console.warn(`Unusual WER value for ${modelId}:`, metrics.wer);
              }
            } else {
              console.warn(`No metrics for model ${modelId}`);
            }
          });
        }
        
        // Show text comparison
        if (hasGroundTruth) {
          console.log('=== TEXT COMPARISON ===');
          console.log('Ground Truth sent:', groundTruthContent);
          console.log('Cleaned Ground Truth from response:', response.data.ground_truth);
          selectedModels.forEach(modelId => {
            const ocrText = response.data.results[modelId]?.text;
            console.log(`${modelId} OCR Result:`, ocrText);
          });
          console.log('=== END TEXT COMPARISON ===');
        }
        
        // Select first selected model as default
        const defaultModel = activeModelTab || selectedModels[0];
        setActiveModelTab(defaultModel);
        
        // Format results
        const result = {
          image: fileData,
          ocrData: response.data,
          // Use metrics from selected tab model, or first model if none selected yet
          metrics: response.data.metrics ? {
            cer: response.data.metrics[defaultModel]?.cer || 'N/A',
            wer: response.data.metrics[defaultModel]?.wer || 'N/A', 
            iou: response.data.metrics[defaultModel]?.iou || 'N/A',
            runtime: response.data.metrics[defaultModel]?.runtime || 'N/A'
          } : {
            cer: 'N/A',
            wer: 'N/A',
            iou: 'N/A',
            runtime: 'N/A'
          },
          modelResults: response.data.results || {},
          editedText: response.data.results[defaultModel]?.text || '',
          groundTruth: response.data.ground_truth || groundTruthContent || '',
          hasGroundTruth: hasGroundTruth
        };
        
        results.push(result);
      }
      
      setOcrResults(results);
      setActiveResultIndex(0); // Show first result after processing complete
      
      // Check summary
      const withGT = results.filter(r => r.hasGroundTruth).length;
      const withoutGT = results.length - withGT;
      
      if (withGT > 0 && withoutGT > 0) {
        setMessage({ 
          type: 'info', 
          text: `Processing successful: ${withGT} images with Ground Truth, ${withoutGT} images without Ground Truth` 
        });
      } else if (withGT === 0 && showGroundTruth) {
        setMessage({ 
          type: 'warning', 
          text: 'No Ground Truth found matching any images - CER/WER cannot be calculated' 
        });
      } else {
        setMessage({ type: 'success', text: `Successfully processed OCR for ${selectedFiles.length} images` });
      }
      
    } catch (error) {
      console.error('OCR processing error:', error);
      setMessage({ type: 'error', text: 'Error occurred during OCR processing' });
    } finally {
      setProcessing(false);
    }
  };
  
  // Function to enter text edit mode
  const handleEditText = (index) => {
    setEditMode(true);
    setEditedText(ocrResults[index].editedText || '');
  };
  
  // Function to save edited text
  const saveEditedText = async () => {
    if (activeResultIndex < 0 || activeResultIndex >= ocrResults.length) return;
    
    try {
      const updatedResults = [...ocrResults];
      updatedResults[activeResultIndex].editedText = editedText;
      
      // Send data to API for saving
      const formData = new FormData();
      formData.append('image_path', updatedResults[activeResultIndex].image.name);
      formData.append('edited_text', editedText);
      
      await api.post('/save-ocr-edit', formData);
      
      setOcrResults(updatedResults);
      setEditMode(false);
      
      setMessage({ type: 'success', text: 'Successfully saved edited text' });
      
      // Clear message after 3 seconds
      setTimeout(() => {
        setMessage(null);
      }, 3000);
      
    } catch (error) {
      console.error('Error saving edited text:', error);
      setMessage({ type: 'error', text: 'Error saving edited text' });
    }
  };
  
  // Function to generate OCR results report as PDF
  const generatePdfReport = () => {
    setMessage({ type: 'info', text: 'Generating PDF report...' });
    
    // Create PDF generation proxy (in real code would call PDF library like jsPDF)
    setTimeout(() => {
      setMessage({ type: 'success', text: 'Successfully generated PDF report' });
      
      // Clear message after 3 seconds
      setTimeout(() => {
        setMessage(null);
      }, 3000);
    }, 1500);
  };
  
  // Clear URLs when component is destroyed
  useEffect(() => {
    return () => {
      selectedFiles.forEach(fileData => {
        URL.revokeObjectURL(fileData.preview);
      });
    };
  }, [selectedFiles]);
  
  // Set activeModelTab when selectedModels changes
  useEffect(() => {
    if (selectedModels.length > 0 && !activeModelTab) {
      setActiveModelTab(selectedModels[0]);
    }
  }, [selectedModels, activeModelTab]);
  
  // Function to get background color based on CER
  const getBackgroundColorForCER = (cer) => {
    if (cer === 'N/A') return 'bg-gray-100';
    const cerValue = parseFloat(cer);
    if (isNaN(cerValue)) return 'bg-gray-100';
    if (cerValue <= 0.1) return 'bg-green-100';
    if (cerValue <= 0.3) return 'bg-yellow-100';
    return 'bg-red-100';
  };
  
  // Function to select model tab
  const selectModelTab = (modelId) => {
    setActiveModelTab(modelId);
    updateActiveMetrics(modelId);
  };
  
  // Show metrics details
  const toggleMetricsDetails = () => {
    setShowMetricsDetails(!showMetricsDetails);
  };
  
  // Function to display correct metrics according to selected tab
  const getCurrentMetrics = (result) => {
    if (!result.ocrData.metrics || !activeModelTab) {
      return result.metrics;
    }
    
    const modelMetrics = result.ocrData.metrics[activeModelTab];
    if (modelMetrics) {
      return {
        cer: modelMetrics.cer || 'N/A',
        wer: modelMetrics.wer || 'N/A',
        iou: modelMetrics.iou || 'N/A',
        runtime: modelMetrics.runtime || 'N/A'
      };
    }
    
    return result.metrics;
  };
  
  // Create component to display OCR results (sidebar style)
  const renderOCRResults = () => {
    if (ocrResults.length === 0) return null;
    
    // Check if selected result is valid
    if (activeResultIndex < 0 || activeResultIndex >= ocrResults.length) {
      setActiveResultIndex(0);
      return null;
    }
    
    const activeResult = ocrResults[activeResultIndex];
    const currentMetrics = getCurrentMetrics(activeResult);
    
    return (
      <div className="mt-6" ref={resultsContainerRef}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold">OCR Results ({ocrResults.length} images)</h3>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {/* Sidebar for selecting images */}
          <div className="md:col-span-1 border rounded-lg p-3 h-fit">
            <h4 className="font-medium mb-2">Processed Images</h4>
            <div className="space-y-2 max-h-[600px] overflow-y-auto">
              {ocrResults.map((result, index) => {
                // Show CER according to selected tab model
                const displayMetrics = getCurrentMetrics(result);
                
                return (
                  <div 
                    key={index} 
                    className={`p-2 rounded-md cursor-pointer flex items-center ${
                      index === activeResultIndex ? 'bg-blue-100 border border-blue-400' : 'hover:bg-gray-100'
                    }`}
                    onClick={() => selectResult(index)}
                  >
                    <div className="w-12 h-12 mr-2 flex-shrink-0">
                      <img 
                        src={result.image.preview} 
                        alt={result.image.name}
                        className="w-full h-full object-cover rounded"
                      />
                    </div>
                    <div className="overflow-hidden">
                      <div className="text-sm truncate" title={result.image.name}>
                        {result.image.name}
                      </div>
                      <div className="text-xs text-gray-500">
                        CER: {displayMetrics.cer}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          
          {/* Display results for selected image */}
          <div className="md:col-span-3 lg:col-span-4 border rounded-lg overflow-hidden">
            <div className="bg-gray-50 px-4 py-3 flex justify-between items-center border-b">
              <h4 className="font-medium">{activeResult.image.name}</h4>
              <div className="flex items-center">
                <button
                  onClick={() => toggleMetricsDetails()}
                  className="flex items-center text-blue-600 hover:text-blue-800 mr-3"
                >
                  <FaChartBar className="mr-1" /> {showMetricsDetails ? 'Hide' : 'Show'} Metrics Details
                </button>
                <button
                  onClick={() => handleEditText(activeResultIndex)}
                  className="flex items-center text-blue-600 hover:text-blue-800"
                  disabled={editMode}
                >
                  <FaEdit className="mr-1" /> Edit Text
                </button>
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4">
              {/* Display image */}
              <div>
                <div className="aspect-w-16 aspect-h-9 mb-2 relative">
                  <canvas
                    ref={(canvas) => {
                      if (canvas && activeResult.modelResults[activeModelTab]) {
                        const img = new Image();
                        img.onload = () => {
                          const ctx = canvas.getContext('2d');
                          canvas.width = img.width;
                          canvas.height = img.height;
                          ctx.drawImage(img, 0, 0);

                          // Draw bounding boxes if available
                          const boxes = activeResult.modelResults[activeModelTab]?.boxes;
                          console.log('DEBUG - Drawing boxes:', {
                            activeModelTab,
                            boxes,
                            boxCount: boxes?.length,
                            firstBox: boxes?.[0]
                          });

                          if (boxes && Array.isArray(boxes)) {
                            ctx.strokeStyle = '#3B82F6'; // Blue color
                            ctx.lineWidth = 2;

                            boxes.forEach(box => {
                              if (Array.isArray(box)) {
                                if (box.length === 8) {
                                  // Format: [x1, y1, x2, y2, x3, y3, x4, y4] - polygon (EasyOCR)
                                  ctx.beginPath();
                                  ctx.moveTo(box[0], box[1]);
                                  ctx.lineTo(box[2], box[3]);
                                  ctx.lineTo(box[4], box[5]);
                                  ctx.lineTo(box[6], box[7]);
                                  ctx.closePath();
                                  ctx.stroke();
                                } else if (box.length === 4 && Array.isArray(box[0])) {
                                  // Format: [[x1, y1], [x2, y2], [x3, y3], [x4, y4]] - nested array (Tesseract)
                                  ctx.beginPath();
                                  ctx.moveTo(box[0][0], box[0][1]);
                                  ctx.lineTo(box[1][0], box[1][1]);
                                  ctx.lineTo(box[2][0], box[2][1]);
                                  ctx.lineTo(box[3][0], box[3][1]);
                                  ctx.closePath();
                                  ctx.stroke();
                                } else if (box.length === 4) {
                                  // Format: [x_min, y_min, x_max, y_max] - rectangle
                                  const [x1, y1, x2, y2] = box;
                                  const width = x2 - x1;
                                  const height = y2 - y1;
                                  ctx.strokeRect(x1, y1, width, height);
                                }
                              } else if (box.x !== undefined && box.y !== undefined && box.width !== undefined && box.height !== undefined) {
                                // Format: {x, y, width, height}
                                ctx.strokeRect(box.x, box.y, box.width, box.height);
                              }
                            });
                          }
                        };
                        img.src = activeResult.image.preview;
                      }
                    }}
                    className="object-contain w-full border rounded"
                    style={{ maxHeight: '400px' }}
                  />
                </div>
                
                {/* Display Metrics data */}
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div className={`p-2 rounded ${getBackgroundColorForCER(currentMetrics.cer)}`}>
                    <span className="text-sm font-medium block">Character Error Rate</span>
                    <span className="text-lg">{currentMetrics.cer}</span>
                  </div>
                  <div className="p-2 rounded bg-gray-100">
                    <span className="text-sm font-medium block">Word Error Rate</span>
                    <span className="text-lg">{currentMetrics.wer}</span>
                  </div>
                  <div className="p-2 rounded bg-gray-100">
                    <span className="text-sm font-medium block">IOU</span>
                    <span className="text-lg">{currentMetrics.iou}</span>
                  </div>
                  <div className="p-2 rounded bg-gray-100">
                    <span className="text-sm font-medium block">Runtime (ms)</span>
                    <span className="text-lg">{currentMetrics.runtime}</span>
                  </div>
                </div>
                
                {/* Show additional metrics details */}
                {showMetricsDetails && activeResult.ocrData.metrics && (
                  <div className="mt-3 border rounded p-3 bg-blue-50">
                    <h5 className="font-medium mb-2">Metrics Details for Each Model</h5>
                    <div className="space-y-2 text-sm">
                      {selectedModels.map(modelId => {
                        const metrics = activeResult.ocrData?.metrics?.[modelId] || {};
                        return (
                          <div key={modelId} className="grid grid-cols-4 gap-2">
                            <div className="font-medium">
                              {availableModels.find(m => m.id === modelId)?.name || modelId}:
                            </div>
                            <div className={`${getBackgroundColorForCER(metrics.cer || 'N/A')} px-1 rounded`}>
                              CER: {metrics.cer || 'N/A'}
                            </div>
                            <div>WER: {metrics.wer || 'N/A'}</div>
                            <div>Runtime: {metrics.runtime || 'N/A'} ms</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                
                {/* Show Ground Truth status */}
                {activeResult.hasGroundTruth ? (
                  <div className="mt-2 p-2 bg-green-100 text-green-800 rounded text-sm">
                    Has Ground Truth - CER/WER can be calculated
                  </div>
                ) : (
                  <div className="mt-2 p-2 bg-gray-100 text-gray-600 rounded text-sm">
                    No Ground Truth - CER/WER cannot be calculated
                  </div>
                )}
              </div>
              
              {/* Display text results */}
              <div>
                {/* Show results from each model - tabs for selecting model */}
                <div>
                  <h5 className="font-medium mb-2">Results from Each Model</h5>

                  {/* Tabs for selecting model */}
                  <div className="flex border-b mb-3">
                    {selectedModels.map(modelId => (
                      <button
                        key={modelId}
                        onClick={() => selectModelTab(modelId)}
                        className={`px-3 py-2 focus:outline-none ${
                          activeModelTab === modelId
                            ? 'border-b-2 border-blue-500 text-blue-600 font-medium'
                            : 'text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        {availableModels.find(m => m.id === modelId)?.name || modelId}
                      </button>
                    ))}
                  </div>

                  {/* Show results according to selected model */}
                  {selectedModels.map(modelId => (
                    <div
                      key={modelId}
                      className={`p-3 border rounded ${
                        activeModelTab === modelId ? 'block' : 'hidden'
                      }`}
                    >
                      <div className="flex justify-between mb-2">
                        <span className="font-medium">
                          {availableModels.find(m => m.id === modelId)?.name || modelId}
                        </span>
                        <div className="text-sm text-gray-500">
                          <span className="mr-3">
                            Runtime: {activeResult.modelResults[modelId]?.runtime || 'N/A'} ms
                          </span>
                          {activeResult.hasGroundTruth && activeResult.ocrData.metrics?.[modelId] && (
                            <>
                              <span className="mr-3">
                                CER: {activeResult.ocrData.metrics[modelId].cer || 'N/A'}
                              </span>
                              <span>
                                WER: {activeResult.ocrData.metrics[modelId].wer || 'N/A'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="mt-1 whitespace-pre-wrap bg-gray-50 p-2 rounded">
                        {activeResult.modelResults[modelId]?.text || 'No text found'}
                      </div>

                      {/* Show Bounding Boxes data if available */}
                      {activeResult.modelResults[modelId]?.boxes && (
                        <div className="mt-3">
                          <details>
                            <summary className="text-sm font-medium cursor-pointer">
                              Show Bounding Box Coordinates ({activeResult.modelResults[modelId].boxes.length} boxes)
                            </summary>
                            <div className="mt-2 text-sm bg-gray-50 p-2 rounded overflow-x-auto max-h-32 overflow-y-auto">
                              <pre>{JSON.stringify(activeResult.modelResults[modelId].boxes, null, 2)}</pre>
                            </div>
                          </details>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Show Ground Truth if available */}
                {activeResult.hasGroundTruth && activeResult.groundTruth && (
                  <div className="mt-4">
                    <h5 className="font-medium mb-1">Ground Truth</h5>
                    <div className="p-3 bg-green-50 rounded min-h-[80px] whitespace-pre-wrap">
                      {activeResult.groundTruth || 'No Ground Truth'}
                    </div>
                  </div>
                )}

                {/* Edit Mode */}
                {editMode && (
                  <div className="mt-4">
                    <label className="block text-sm font-medium mb-1">Edit Text</label>
                    <textarea
                      className="w-full h-32 p-2 border rounded focus:ring-2 focus:ring-blue-500"
                      value={editedText}
                      onChange={(e) => setEditedText(e.target.value)}
                    />
                    <div className="flex justify-end mt-2">
                      <button
                        onClick={() => setEditMode(false)}
                        className="px-3 py-1 mr-2 rounded border"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={saveEditedText}
                        className="px-3 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 flex items-center"
                      >
                        <FaSave className="mr-1" /> Save
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };
  
  return (
    <div className="container mx-auto px-4 py-8">
      <h2 className="text-2xl font-bold mb-6">OCR Run</h2>
      
      {/* Show notification messages */}
      {message && (
        <div className={`mb-4 p-3 rounded ${
          message.type === 'success' ? 'bg-green-100 text-green-800' : 
          message.type === 'info' ? 'bg-blue-100 text-blue-800' :
          message.type === 'warning' ? 'bg-yellow-100 text-yellow-800' :
          'bg-red-100 text-red-800'
        }`}>
          {message.text}
        </div>
      )}
      
      <div className="bg-white p-6 rounded-lg shadow-md">
        <div className="mb-6">
          <h3 className="text-lg font-bold mb-3">1. Select OCR Model</h3>
          <div className="flex flex-wrap gap-2">
            {availableModels.map(model => (
              <button
                key={model.id}
                onClick={() => toggleModelSelection(model.id)}
                className={`px-3 py-2 rounded-md ${
                  selectedModels.includes(model.id)
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-200 text-gray-800'
                }`}
              >
                {model.name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-gray-600">
            Select the models you want to use for OCR processing (can select more than 1 model)
          </p>
        </div>
        
        <div className="mb-6">
          <h3 className="text-lg font-bold mb-3">2. Upload Images</h3>
          <div className="flex items-center">
            <button
              onClick={handleFileSelect}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 flex items-center"
              disabled={processing}
            >
              <FaUpload className="mr-2" /> Select Images
            </button>
            
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFilesChange}
              accept="image/*"
              multiple
              className="hidden"
            />
            
            {/* Option to use Ground Truth */}
            <div className="ml-4">
              <label className="inline-flex items-center">
                <input
                  type="checkbox"
                  checked={showGroundTruth}
                  onChange={() => setShowGroundTruth(!showGroundTruth)}
                  className="form-checkbox h-5 w-5 text-blue-600"
                />
                <span className="ml-2">Use Ground Truth</span>
              </label>
            </div>
            
            {/* Ground Truth upload button */}
            {showGroundTruth && (
              <button
                onClick={handleGroundTruthSelect}
                className="ml-4 px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 flex items-center"
                disabled={processing}
              >
                <FaUpload className="mr-2" /> Ground Truth (.txt)
              </button>
            )}
            
            <input
              type="file"
              ref={groundTruthInputRef}
              onChange={handleGroundTruthFilesChange}
              accept=".txt"
              multiple
              className="hidden"
            />
          </div>
          
          {/* Description about Ground Truth */}
          {showGroundTruth && (
            <div className="mt-2">
              <p className="text-sm text-gray-600 mb-1">
                Upload .txt files with filenames matching the images (without extension) to use as Ground Truth
              </p>
              <p className="text-sm text-gray-600 mb-1">
                <span className="font-medium">Ground Truth Format:</span> Plain text in .txt file (should not contain coordinates)
              </p>
              <p className="text-sm text-red-600">
                <span className="font-medium">Note:</span> If Ground Truth file contains coordinates and text, e.g. "53,31,243,31,243,75,53,75,computer" 
                the system will extract only the text for CER/WER calculation
              </p>
            </div>
          )}
          
          {/* Show list of selected files */}
          {selectedFiles.length > 0 && (
            <div className="mt-4">
              <h4 className="font-medium mb-2">Selected Images ({selectedFiles.length})</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                {selectedFiles.map((fileData, index) => (
                  <div key={index} className="border rounded-md p-2 flex flex-col">
                    <div className="relative mb-2">
                      <img
                        src={fileData.preview}
                        alt={fileData.name}
                        className="w-full h-20 object-contain"
                      />
                      <button
                        onClick={() => removeFile(index)}
                        className="absolute top-0 right-0 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center"
                        title="Remove image"
                      >
                        &times;
                      </button>
                    </div>
                    <div className="text-xs truncate" title={fileData.name}>{fileData.name}</div>
                    <div className="text-xs text-gray-500">
                      {(fileData.size / 1024).toFixed(1)} KB
                    </div>
                    
                    {/* Show whether has Ground Truth or not */}
                    {showGroundTruth && (
                      <div className="mt-1">
                        {hasMatchingGroundTruth(fileData.name, groundTruthFiles) ? (
                          <span className="text-xs bg-green-100 text-green-800 px-1 py-0.5 rounded-full text-center block">
                            Has GT
                          </span>
                        ) : (
                          <span className="text-xs bg-gray-100 text-gray-800 px-1 py-0.5 rounded-full text-center block">
                            No GT
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {/* Show list of uploaded Ground Truth */}
          {showGroundTruth && groundTruthFiles.length > 0 && (
            <div className="mt-4">
              <h4 className="font-medium mb-2">Ground Truth Files ({groundTruthFiles.length})</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {groundTruthFiles.map((gtFile, index) => (
                  <div key={index} className="border rounded-md p-2 bg-green-50">
                    <div className="text-sm font-medium truncate" title={gtFile.name}>
                      {gtFile.name}
                    </div>
                    <div className="text-xs text-gray-600 mt-1">
                      Content: {gtFile.content.length > 50 ? 
                        `${gtFile.content.substring(0, 50)}...` : 
                        gtFile.content}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        
        <div className="mb-4">
          <h3 className="text-lg font-bold mb-3">3. Process OCR</h3>
          <button
            onClick={processOCR}
            disabled={processing || selectedFiles.length === 0 || selectedModels.length === 0}
            className={`px-4 py-2 rounded flex items-center ${
              processing || selectedFiles.length === 0 || selectedModels.length === 0
                ? 'bg-gray-300 cursor-not-allowed'
                : 'bg-green-600 hover:bg-green-700 text-white'
            }`}
          >
            {processing ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div> Processing...
              </>
            ) : (
              <>
                <FaPlay className="mr-2" /> Start OCR Processing
              </>
            )}
          </button>
        </div>
        
        {/* Show OCR results */}
        {renderOCRResults()}
      </div>
    </div>
  );
};

export default OCRRun;