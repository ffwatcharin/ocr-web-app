import { useState, useEffect, useRef } from 'react';
import api from '../utils/api';
import { FaPlus, FaMousePointer, FaTrash, FaUpload, FaCamera, FaDownload, FaEye, FaEyeSlash, FaRobot, FaCog } from 'react-icons/fa';
import JSZip from 'jszip';

const ImageLabeler = ({ imagePath, processedResult }) => {
  const [loading, setLoading] = useState(false);
  const [image, setImage] = useState(null);
  const [labels, setLabels] = useState([]);
  const [activeLabel, setActiveLabel] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [imageMetadata, setImageMetadata] = useState(null);
  const [importing, setImporting] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const [labelVisibility, setLabelVisibility] = useState({});
  
  // Add state to store original filename from API response
  const [originalFilename, setOriginalFilename] = useState(null);
  
  // CRAFT integration states
  const [craftStatus, setCraftStatus] = useState(null);
  const [craftProcessing, setCraftProcessing] = useState(false);
  const [showCraftPanel, setShowCraftPanel] = useState(false);
  const [craftConfig, setCraftConfig] = useState({
    textThreshold: 0.7,
    linkThreshold: 0.4,
    lowText: 0.4,
    canvasSize: 1280,
    magRatio: 1.5
  });
  
  // Drawing states
  const [mode, setMode] = useState('select'); // 'select', 'rect'
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStartPoint, setDrawStartPoint] = useState({ x: 0, y: 0 });
  const [drawEndPoint, setDrawEndPoint] = useState({ x: 0, y: 0 });
  
  // Mouse position state for crosshair
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });
  const [showCrosshair, setShowCrosshair] = useState(false);
  
  // Resize and drag states
  const [resizing, setResizing] = useState(false);
  const [resizePoint, setResizePoint] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  
  const svgRef = useRef(null);
  const imageRef = useRef(null);
  const containerRef = useRef(null);
  const fileInputRef = useRef(null);
  const canvasRef = useRef(null);
  const labelListRef = useRef(null);
  
  // Constants for bounding box colors
  const COLORS = ['#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0', '#9966FF'];
  
  // Load CRAFT status on component mount
  useEffect(() => {
    loadCraftStatus();
  }, []);
  
  // Load CRAFT status
  const loadCraftStatus = async () => {
    try {
      const response = await api.get('/craft/status');
      setCraftStatus(response.data);
    } catch (error) {
      console.error('Error loading CRAFT status:', error);
      setCraftStatus({ 
        service_status: 'error', 
        model_loaded: false,
        message: 'CRAFT service unavailable'
      });
    }
  };
  
  // Run CRAFT detection on current image
  const runCraftDetection = async () => {
    if (!imagePath) {
      setMessage({ type: 'error', text: 'No image loaded' });
      return;
    }
    
    setCraftProcessing(true);
    setMessage(null);
    
    try {
      // Create FormData for CRAFT detection
      const formData = new FormData();
      formData.append('image_path', imagePath);
      formData.append('text_threshold', craftConfig.textThreshold);
      formData.append('link_threshold', craftConfig.linkThreshold);
      formData.append('low_text', craftConfig.lowText);
      formData.append('canvas_size', craftConfig.canvasSize);
      formData.append('mag_ratio', craftConfig.magRatio);
      
      const response = await api.post('/craft/detect-for-labeling', formData);
      
      if (response.data.success) {
        // Replace current labels with CRAFT detections
        const craftLabels = response.data.detections.map(detection => ({
          coordinates: detection.coordinates,
          text: detection.text || `CRAFT_${Math.random().toString(36).substr(2, 5)}`,
          type: 'rect',
          source: 'craft'
        }));
        
        setLabels(craftLabels);
        
        // Initialize visibility state for CRAFT labels
        const initialVisibility = {};
        craftLabels.forEach((_, index) => {
          initialVisibility[index] = true;
        });
        setLabelVisibility(initialVisibility);
        
        setMessage({ 
          type: 'success', 
          text: `CRAFT detected ${craftLabels.length} text regions in ${response.data.processing_time?.toFixed(0)}ms` 
        });
        
        // Update CRAFT status
        await loadCraftStatus();
        
      } else if (response.data.use_fallback) {
        // Fallback to EasyOCR if CRAFT is not available
        setMessage({ 
          type: 'warning', 
          text: 'CRAFT model not loaded. Using EasyOCR fallback detection.' 
        });
        loadImageAndLabels(); // This will use EasyOCR
      } else {
        setMessage({ type: 'error', text: response.data.message || 'CRAFT detection failed' });
      }
      
    } catch (error) {
      console.error('CRAFT detection error:', error);
      setMessage({ type: 'error', text: 'CRAFT detection failed. Using EasyOCR fallback.' });
      loadImageAndLabels(); // Fallback to EasyOCR
    } finally {
      setCraftProcessing(false);
      
      // Clear message after 5 seconds
      setTimeout(() => {
        setMessage(null);
      }, 5000);
    }
  };
  
  // Load image and existing labels (with CRAFT integration)
  useEffect(() => {
    if (imagePath) {
      // If we have processed results, use those
      if (processedResult) {
        setImage({
          path: processedResult.image_path,
          src: processedResult.base64_image
        });
        
        // Store original filename from processedResult
        if (processedResult.original_filename) {
          setOriginalFilename(processedResult.original_filename);
        }
        
        const ocrLabels = processedResult.detections.map(detection => ({
          coordinates: detection.coordinates,
          text: detection.text,
          type: 'rect',
          source: 'easyocr'
        }));
        
        setLabels(ocrLabels);
        
        // Initialize visibility state for all labels (all visible by default)
        const initialVisibility = {};
        ocrLabels.forEach((_, index) => {
          initialVisibility[index] = true;
        });
        setLabelVisibility(initialVisibility);
      } else {
        // Check if CRAFT model is available and ask user preference
        if (craftStatus?.model_loaded) {
          const useCraft = window.confirm(
            'CRAFT model is available! Would you like to use CRAFT detection instead of EasyOCR?\n\n' +
            'CRAFT: Custom trained model for text detection\n' +
            'EasyOCR: General purpose OCR with text recognition\n\n' +
            'Click OK for CRAFT or Cancel for EasyOCR'
          );
          
          if (useCraft) {
            runCraftDetection();
            return;
          }
        }
        
        // Otherwise load and process the image with EasyOCR
        loadImageAndLabels();
      }
    }
  }, [imagePath, processedResult, craftStatus]);

  // Update metadata when image is loaded
  useEffect(() => {
    if (image) {
      const img = imageRef.current;
      
      if (img && img.complete) {
        updateImageMetadata();
      } else if (img) {
        img.onload = () => {
          updateImageMetadata();
        };
      }
    }
  }, [image]);
  
  // Update SVG size using ResizeObserver with immediate update
  useEffect(() => {
    if (!imageRef.current) return;
    
    const updateOnResize = () => {
      // Force immediate update
      requestAnimationFrame(() => {
        updateImageMetadata();
      });
    };
    
    const observer = new ResizeObserver(updateOnResize);
    observer.observe(imageRef.current);
    
    // Also listen to window resize as backup
    window.addEventListener('resize', updateOnResize);
    
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateOnResize);
    };
  }, [image]);
  
  // Add global mouse up handler for resize/drag operations
  useEffect(() => {
    const handleGlobalMouseUp = () => {
      if (resizing) {
        setResizing(false);
        setResizePoint(null);
      }
      
      if (dragging) {
        setDragging(false);
      }
    };
    
    window.addEventListener('mouseup', handleGlobalMouseUp);
    
    return () => {
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [resizing, dragging]);

  // Add keyboard shortcut for rectangle mode
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Check if user is in a text input
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        return;
      }

      // For Mac: Cmd+G, For Windows/Linux: Ctrl+G
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const modifierKey = isMac ? e.metaKey : e.ctrlKey;

      if (modifierKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        e.stopPropagation();
        setMode('rect');
        setIsDrawing(false);
        // Show crosshair immediately when switching to rect mode
        setShowCrosshair(true);
        return;
      }

      // For Mac: Cmd+H, For Windows/Linux: Ctrl+H - Smart toggle all labels
      if (modifierKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        e.stopPropagation();
        toggleAllLabels();
        return;
      }

      // For Mac: Cmd+R, For Windows/Linux: Ctrl+R - Run CRAFT detection
      if (modifierKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        e.stopPropagation();
        if (craftStatus?.model_loaded && !craftProcessing) {
          runCraftDetection();
        }
        return;
      }

      // ESC key to switch back to select mode
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMode('select');
        setIsDrawing(false);
        setActiveLabel(null);
        return;
      }
    };

    // Add event listener
    window.addEventListener('keydown', handleKeyDown, true);

    // Cleanup function
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [labels.length, labelVisibility, craftStatus, craftProcessing]); 

  // Prevent accidental page refresh
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      // Check if there are labels that might not be saved
      if (labels.length > 0) {
        // Modern browsers require returnValue to be set
        e.preventDefault();
        e.returnValue = '';
        
        // Some browsers require a string to be returned
        return 'You have unsaved label data. If you leave this page, the data will be lost.';
      }
    };

    // Add the event listener
    window.addEventListener('beforeunload', handleBeforeUnload);

    // Cleanup function
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [labels.length]); 
  
  // Function to update image metadata consistently with better error handling
  const updateImageMetadata = () => {
    const img = imageRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;
    
    const rect = img.getBoundingClientRect();
    
    // Only update if we have valid dimensions
    if (rect.width > 0 && rect.height > 0 && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setImageMetadata({
        width: img.naturalWidth,
        height: img.naturalHeight,
        displayWidth: rect.width,
        displayHeight: rect.height,
        offsetLeft: rect.left,
        offsetTop: rect.top
      });
    }
  };
  
  const loadImageAndLabels = async () => {
    try {
      setLoading(true);
      setMessage(null);
      
      // Create FormData and send data as FormData
      const formData = new FormData();
      formData.append('image_path', imagePath);
      
      const response = await api.post('/process-image', formData);
      
      // Set the image
      setImage({
        path: response.data.image_path,
        src: response.data.base64_image
      });
      
      // Store original filename from API response
      if (response.data.original_filename) {
        setOriginalFilename(response.data.original_filename);
      }
      
      // Now try to load existing labels
      try {
        const labelsResponse = await api.get(`/load-labels/${imagePath}`);
        if (labelsResponse.data.labels && labelsResponse.data.labels.length > 0) {
          // Add type property if it doesn't exist
          const typedLabels = labelsResponse.data.labels.map(label => ({
            ...label,
            type: label.type || 'rect',
            source: label.source || 'manual'
          }));
          setLabels(typedLabels);
          
          // Initialize visibility state for existing labels
          const initialVisibility = {};
          typedLabels.forEach((_, index) => {
            initialVisibility[index] = true;
          });
          setLabelVisibility(initialVisibility);
        } else {
          // If no existing labels, use EasyOCR detections
          const ocrLabels = response.data.detections.map(detection => ({
            coordinates: detection.coordinates,
            text: detection.text,
            type: 'rect',
            source: 'easyocr'
          }));
          setLabels(ocrLabels);
          
          // Initialize visibility state for OCR labels
          const initialVisibility = {};
          ocrLabels.forEach((_, index) => {
            initialVisibility[index] = true;
          });
          setLabelVisibility(initialVisibility);
        }
      } catch (labelErr) {
        // If loading labels fails, use EasyOCR detections
        const ocrLabels = response.data.detections.map(detection => ({
          coordinates: detection.coordinates,
          text: detection.text,
          type: 'rect',
          source: 'easyocr'
        }));
        setLabels(ocrLabels);
        
        // Initialize visibility state for OCR labels
        const initialVisibility = {};
        ocrLabels.forEach((_, index) => {
          initialVisibility[index] = true;
        });
        setLabelVisibility(initialVisibility);
      }
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to process image' });
    } finally {
      setLoading(false);
    }
  };

  // Get scale factors with safety checks
  const getScaleFactors = () => {
    if (!imageMetadata || !imageMetadata.width || !imageMetadata.height || 
        !imageMetadata.displayWidth || !imageMetadata.displayHeight) {
      return { scaleX: 1, scaleY: 1 };
    }
    
    // Calculate actual scaling factors based on current displayed vs natural dimensions
    const scaleX = imageMetadata.displayWidth / imageMetadata.width;
    const scaleY = imageMetadata.displayHeight / imageMetadata.height;
    
    // Safety check for invalid scale factors
    if (!isFinite(scaleX) || !isFinite(scaleY) || scaleX <= 0 || scaleY <= 0) {
      return { scaleX: 1, scaleY: 1 };
    }
    
    return { scaleX, scaleY };
  };
  
  // Transform original image coordinates to display coordinates
  const transformToDisplayCoords = (coords) => {
    if (!coords || coords.length < 4) return coords;
    
    const { scaleX, scaleY } = getScaleFactors();
    const transformedCoords = [];
    
    for (let i = 0; i < coords.length; i += 2) {
      transformedCoords.push(coords[i] * scaleX);
      transformedCoords.push(coords[i + 1] * scaleY);
    }
    
    return transformedCoords;
  };
  
  // Transform display coordinates to original image coordinates
  const transformToOriginalCoords = (coords) => {
    if (!coords || coords.length < 4) return coords;
    
    const { scaleX, scaleY } = getScaleFactors();
    const transformedCoords = [];
    
    for (let i = 0; i < coords.length; i += 2) {
      transformedCoords.push(coords[i] / scaleX);
      transformedCoords.push(coords[i + 1] / scaleY);
    }
    
    return transformedCoords;
  };

  // Function to scroll to selected label in sidebar
  const scrollToLabel = (labelIndex) => {
    if (labelListRef.current) {
      const labelElement = labelListRef.current.children[labelIndex];
      if (labelElement) {
        labelElement.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'nearest' 
        });
      }
    }
  };

  // Helper function to get base filename with proper priority order
  const getBaseFileName = () => {
    // Priority order for finding filename:
    // 1. originalFilename from state (from API response)
    // 2. original_filename from processedResult  
    // 3. image_path from processedResult
    // 4. image.path
    // 5. default 'image'
    
    let fullFileName = '';
    
    if (originalFilename) {
      // Use original filename from state
      fullFileName = originalFilename;
    } else if (processedResult && processedResult.original_filename) {
      // Use original filename from processedResult
      fullFileName = processedResult.original_filename;
    } else if (processedResult && processedResult.image_path) {
      // Use image_path from processedResult
      fullFileName = processedResult.image_path;
    } else if (image && image.path) {
      // Use path from image
      if (image.path.startsWith('database://')) {
        fullFileName = 'image.jpg'; // default for database path
      } else {
        fullFileName = image.path.split('/').pop();
      }
    } else {
      return 'image'; // default fallback
    }
    
    let originalFileName = fullFileName;
    
    // Remove UUID prefix if exists (format: uuid_filename.ext)
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_/i;
    if (uuidRegex.test(fullFileName)) {
      originalFileName = fullFileName.replace(uuidRegex, '');
    }
    
    // Remove file extension
    const lastDotIndex = originalFileName.lastIndexOf('.');
    return lastDotIndex !== -1 ? originalFileName.substring(0, lastDotIndex) : originalFileName;
  };
  
  // Render CRAFT control panel
  const renderCraftPanel = () => {
    if (!showCraftPanel) return null;
    
    return (
      <div className="mb-4 p-4 bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg border border-purple-200">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-semibold text-purple-800 flex items-center">
            <FaRobot className="mr-2" />
            CRAFT Text Detection
          </h3>
          <button
            onClick={() => setShowCraftPanel(false)}
            className="text-gray-500 hover:text-gray-700"
          >
            ×
          </button>
        </div>
        
        {/* CRAFT Status */}
        <div className="mb-3 p-3 bg-white rounded-lg border">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-sm font-medium">Status: </span>
              <span className={`px-2 py-1 rounded-full text-xs ${
                craftStatus?.model_loaded 
                  ? 'bg-green-100 text-green-800' 
                  : 'bg-red-100 text-red-800'
              }`}>
                {craftStatus?.model_loaded ? 'Model Loaded' : 'No Model'}
              </span>
            </div>
            <div className="text-sm text-gray-600">
              Device: {craftStatus?.device_info?.device_type?.toUpperCase() || 'Unknown'}
            </div>
          </div>
          
          {craftStatus?.model_info && Object.keys(craftStatus.model_info).length > 0 && (
            <div className="mt-2 text-xs text-gray-600">
              Model: {craftStatus.model_info.model_architecture || 'CRAFT'} 
              {craftStatus.model_info.epoch && ` (Epoch: ${craftStatus.model_info.epoch})`}
            </div>
          )}
        </div>
        
        {/* CRAFT Configuration */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Text Threshold
            </label>
            <input
              type="number"
              min="0"
              max="1"
              step="0.1"
              value={craftConfig.textThreshold}
              onChange={(e) => setCraftConfig(prev => ({
                ...prev,
                textThreshold: parseFloat(e.target.value)
              }))}
              className="w-full px-2 py-1 text-sm border rounded focus:ring-1 focus:ring-purple-500"
            />
          </div>
        </div>
        
        {/* CRAFT Actions */}
        <div className="flex space-x-2">
          <button
            onClick={runCraftDetection}
            disabled={!imagePath || craftProcessing || !craftStatus?.model_loaded}
            className={`flex-1 px-4 py-2 rounded flex items-center justify-center ${
              !imagePath || craftProcessing || !craftStatus?.model_loaded
                ? 'bg-gray-300 cursor-not-allowed'
                : 'bg-purple-600 hover:bg-purple-700 text-white'
            }`}
          >
            {craftProcessing ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
                Processing...
              </>
            ) : (
              <>
                <FaRobot className="mr-2" />
                Run CRAFT Detection
              </>
            )}
          </button>
          
          <button
            onClick={loadCraftStatus}
            className="px-3 py-2 bg-gray-200 hover:bg-gray-300 rounded flex items-center"
            title="Refresh CRAFT status"
          >
            <FaCog className="text-gray-600" />
          </button>
        </div>
        
        {!craftStatus?.model_loaded && (
          <div className="mt-3 p-2 bg-yellow-100 border border-yellow-300 rounded text-sm text-yellow-800">
            <strong>No CRAFT model loaded.</strong> Go to the CRAFT Tester page to upload your trained model.
          </div>
        )}
      </div>
    );
  };

  // Snap image from bounding box with proper filename handling
  const snapBoundingBox = async (labelIndex) => {
    if (!image || !labels[labelIndex] || !imageMetadata) {
      setMessage({ type: 'error', text: 'Cannot snap: missing image or label data' });
      return;
    }
    
    const label = labels[labelIndex];
    if (!label.coordinates || label.coordinates.length < 8) {
      setMessage({ type: 'error', text: 'Invalid coordinates for snapping' });
      return;
    }
    
    try {
      setSnapping(true);
      setMessage(null);
      
      // Create canvas element for cropping image
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      
      // Create img element to load image
      const img = new Image();
      
      // Wait for image to load
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = image.src;
      });
      
      // Find bounding box from coordinates
      const coords = label.coordinates;
      const xCoords = [coords[0], coords[2], coords[4], coords[6]];
      const yCoords = [coords[1], coords[3], coords[5], coords[7]];
      
      const minX = Math.min(...xCoords);
      const minY = Math.min(...yCoords);
      const maxX = Math.max(...xCoords);
      const maxY = Math.max(...yCoords);
      
      const width = maxX - minX;
      const height = maxY - minY;
      
      // Set canvas size
      canvas.width = width;
      canvas.height = height;
      
      // Draw cropped part from original image
      ctx.drawImage(
        img,
        minX, minY, width, height,  // source rectangle
        0, 0, width, height         // destination rectangle
      );
      
      // Convert canvas to blob
      canvas.toBlob((blob) => {
        if (!blob) {
          setMessage({ type: 'error', text: 'Failed to create image blob' });
          setSnapping(false);
          return;
        }
        
        // Create filename using proper base filename function
        const baseFileName = getBaseFileName();
        const source = label.source || 'unknown';
        const fileName = `${baseFileName}_${source}_label_${labelIndex + 1}`;
        
        // Download image
        const imageUrl = URL.createObjectURL(blob);
        const imageLink = document.createElement('a');
        imageLink.href = imageUrl;
        imageLink.download = `${fileName}.jpg`;
        document.body.appendChild(imageLink);
        imageLink.click();
        document.body.removeChild(imageLink);
        
        // Create and download TXT file
        const txtContent = label.text;
        const txtBlob = new Blob([txtContent], { type: 'text/plain' });
        const txtUrl = URL.createObjectURL(txtBlob);
        const txtLink = document.createElement('a');
        txtLink.href = txtUrl;
        txtLink.download = `${fileName}.txt`;
        document.body.appendChild(txtLink);
        txtLink.click();
        document.body.removeChild(txtLink);
        
        // Clean up URLs
        setTimeout(() => {
          URL.revokeObjectURL(imageUrl);
          URL.revokeObjectURL(txtUrl);
        }, 0);
        
        setMessage({ type: 'success', text: `Snapped ${source.toUpperCase()} label ${labelIndex + 1} successfully` });
        
        // Clear message after 3 seconds
        setTimeout(() => {
          setMessage(null);
        }, 3000);
        
        setSnapping(false);
      }, 'image/jpeg', 0.9);
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to snap bounding box' });
      setSnapping(false);
    }
  };
  
  // Snap all labels and create ZIP file with proper filename handling
  const snapAllBoundingBoxes = async () => {
    if (!image || !labels.length || !imageMetadata) {
      setMessage({ type: 'error', text: 'Cannot snap: missing image or labels' });
      return;
    }
    
    try {
      setSnapping(true);
      setMessage(null);
      
      // Create JSZip instance
      const zip = new JSZip();
      // Use proper base filename function
      const baseFileName = getBaseFileName();
      
      // Create img element to load image
      const img = new Image();
      
      // Wait for image to load
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = image.src;
      });
      
      // Loop through and snap all labels
      for (let i = 0; i < labels.length; i++) {
        const label = labels[i];
        
        if (!label.coordinates || label.coordinates.length < 8) {
          continue; // Skip invalid labels
        }
        
        // Create canvas element for cropping image
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        // Find bounding box from coordinates
        const coords = label.coordinates;
        const xCoords = [coords[0], coords[2], coords[4], coords[6]];
        const yCoords = [coords[1], coords[3], coords[5], coords[7]];
        
        const minX = Math.min(...xCoords);
        const minY = Math.min(...yCoords);
        const maxX = Math.max(...xCoords);
        const maxY = Math.max(...yCoords);
        
        const width = maxX - minX;
        const height = maxY - minY;
        
        // Set canvas size
        canvas.width = width;
        canvas.height = height;
        
        // Draw cropped part from original image
        ctx.drawImage(
          img,
          minX, minY, width, height,  // source rectangle
          0, 0, width, height         // destination rectangle
        );
        
        // Convert canvas to blob
        const imageBlob = await new Promise((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', 0.9);
        });
        
        // Create filename using proper base filename function
        const source = label.source || 'unknown';
        const fileName = `${baseFileName}_${source}_label_${i + 1}`;
        
        // Add image file to ZIP
        zip.file(`${fileName}.jpg`, imageBlob);
        
        // Add TXT file to ZIP
        zip.file(`${fileName}.txt`, label.text);
      }
      
      // Create and download ZIP file
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      // Use proper base filename for ZIP file
      a.download = `${baseFileName}_all_labels.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      
      // Clean up
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 0);
      
      // Count labels by source
      const sourceCount = {};
      labels.forEach(label => {
        const source = label.source || 'unknown';
        sourceCount[source] = (sourceCount[source] || 0) + 1;
      });
      
      const sourceSummary = Object.entries(sourceCount)
        .map(([source, count]) => `${count} ${source.toUpperCase()}`)
        .join(', ');
      
      setMessage({ type: 'success', text: `Created ZIP with ${labels.length} labels (${sourceSummary}) successfully` });
      
      // Clear message after 3 seconds
      setTimeout(() => {
        setMessage(null);
      }, 3000);
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to create ZIP file' });
    } finally {
      setSnapping(false);
    }
  };

  // Start rectangle drawing
  const handleSvgMouseDown = (e) => {
    if (mode !== 'rect') return;
    
    const position = getMousePosition(e);
    setIsDrawing(true);
    setDrawStartPoint(position);
    setDrawEndPoint(position);
  };
  
  // Get mouse position relative to SVG
  const getMousePosition = (e) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    
    const rect = svg.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };
  
  // Updated mouse move handler with crosshair support
  const handleSvgMouseMove = (e) => {
    // Update mouse position for crosshair (always track in rect mode)
    if (mode === 'rect') {
      const position = getMousePosition(e);
      setMousePosition(position);
    }
    
    if (mode === 'rect' && isDrawing) {
      setDrawEndPoint(getMousePosition(e));
    } else if (resizing && activeLabel !== null) {
      handleResize(e);
    } else if (dragging && activeLabel !== null) {
      handleDrag(e);
    }
  };
  
  // Handle mouse enter/leave for crosshair visibility
  const handleSvgMouseEnter = () => {
    if (mode === 'rect') {
      setShowCrosshair(true);
    }
  };
  
  const handleSvgMouseLeave = () => {
    setShowCrosshair(false);
  };
  
  // Finish rectangle drawing
  const handleSvgMouseUp = (e) => {
    if (mode !== 'rect' || !isDrawing) return;
    
    setIsDrawing(false);
    
    // Get final end position
    const endPos = getMousePosition(e);
    
    // Check if box is large enough
    const width = Math.abs(endPos.x - drawStartPoint.x);
    const height = Math.abs(endPos.y - drawStartPoint.y);
    
    if (width < 10 || height < 10) {
      // Box too small, don't create label
      return;
    }
    
    // Make sure the box is correct regardless of drawing direction
    const left = Math.min(drawStartPoint.x, endPos.x);
    const top = Math.min(drawStartPoint.y, endPos.y);
    const right = Math.max(drawStartPoint.x, endPos.x);
    const bottom = Math.max(drawStartPoint.y, endPos.y);
    
    // Create coordinates for the box in display coordinates
    const displayCoords = [
      left, top,       // Top left
      right, top,      // Top right
      right, bottom,   // Bottom right
      left, bottom     // Bottom left
    ];
    
    // Transform to original image coordinates for storage
    const originalCoords = transformToOriginalCoords(displayCoords);
    
    // Prompt for label text
    setTimeout(() => {
      const text = prompt('Enter text for label:');
      if (text) {
        // Add new label
        const newLabels = [
          ...labels, 
          { 
            coordinates: originalCoords.map(c => Math.round(c)), 
            text,
            type: 'rect',
            source: 'manual'
          }
        ];
        setLabels(newLabels);
        
        // Set new label as visible
        setLabelVisibility(prev => ({
          ...prev,
          [newLabels.length - 1]: true
        }));
        
        // Return to select mode
        setMode('select');
      }
    }, 100);
  };
  
  // Handle deselection when clicking on empty space
  const handleSvgBackgroundClick = (e) => {
    if (e.target === svgRef.current) {
      setActiveLabel(null);
    }
  };
  
  // Handle start of resize operation
  const handleResizeStart = (e, labelIndex, cornerType) => {
    e.stopPropagation();
    setActiveLabel(labelIndex);
    setResizing(true);
    setResizePoint(cornerType);
    setShowCrosshair(false); // Hide crosshair during resize
    scrollToLabel(labelIndex);
  };
  
  // Handle resize operation
  const handleResize = (e) => {
    if (!resizing || activeLabel === null || !resizePoint) return;
    
    const label = labels[activeLabel];
    if (!label || !label.coordinates || label.coordinates.length < 8) return;
    
    // Get current mouse position
    const position = getMousePosition(e);
    
    // Get display coordinates
    const displayCoords = transformToDisplayCoords([...label.coordinates]);
    
    // Find corner points
    const xCoords = [displayCoords[0], displayCoords[2], displayCoords[4], displayCoords[6]];
    const yCoords = [displayCoords[1], displayCoords[3], displayCoords[5], displayCoords[7]];
    
    const minX = Math.min(...xCoords);
    const minY = Math.min(...yCoords);
    const maxX = Math.max(...xCoords);
    const maxY = Math.max(...yCoords);
    
    // Update based on which corner is being resized
    let newMinX = minX;
    let newMinY = minY;
    let newMaxX = maxX;
    let newMaxY = maxY;
    
    switch (resizePoint) {
      case 'topLeft':
        newMinX = position.x;
        newMinY = position.y;
        break;
      case 'topRight':
        newMaxX = position.x;
        newMinY = position.y;
        break;
      case 'bottomRight':
        newMaxX = position.x;
        newMaxY = position.y;
        break;
      case 'bottomLeft':
        newMinX = position.x;
        newMaxY = position.y;
        break;
    }
    
    // Create updated rectangle coordinates
    const updatedCoords = [
      newMinX, newMinY,  // Top left
      newMaxX, newMinY,  // Top right
      newMaxX, newMaxY,  // Bottom right
      newMinX, newMaxY   // Bottom left
    ];
    
    // Transform back to original coordinates
    const originalUpdatedCoords = transformToOriginalCoords(updatedCoords);
    
    // Update the label
    const updatedLabels = [...labels];
    updatedLabels[activeLabel] = {
      ...label,
      coordinates: originalUpdatedCoords.map(c => Math.round(c))
    };
    
    setLabels(updatedLabels);
  };
  
  // Handle start of drag operation
  const handleDragStart = (e, labelIndex) => {
    e.stopPropagation();
    setActiveLabel(labelIndex);
    setDragging(true);
    setDragStart(getMousePosition(e));
    setShowCrosshair(false); // Hide crosshair during drag
    scrollToLabel(labelIndex);
  };
  
  // Handle drag operation
  const handleDrag = (e) => {
    if (!dragging || activeLabel === null) return;
    
    const label = labels[activeLabel];
    if (!label || !label.coordinates) return;
    
    // Get current mouse position
    const currentPos = getMousePosition(e);
    
    // Calculate movement delta
    const deltaX = currentPos.x - dragStart.x;
    const deltaY = currentPos.y - dragStart.y;
    
    // Get display coordinates
    const displayCoords = transformToDisplayCoords([...label.coordinates]);
    
    // Move all points by delta
    const updatedDisplayCoords = [];
    for (let i = 0; i < displayCoords.length; i += 2) {
      updatedDisplayCoords.push(displayCoords[i] + deltaX);
      updatedDisplayCoords.push(displayCoords[i + 1] + deltaY);
    }
    
    // Transform back to original coordinates
    const originalUpdatedCoords = transformToOriginalCoords(updatedDisplayCoords);
    
    // Update the label
    const updatedLabels = [...labels];
    updatedLabels[activeLabel] = {
      ...label,
      coordinates: originalUpdatedCoords.map(c => Math.round(c))
    };
    
    setLabels(updatedLabels);
    
    // Update drag start position
    setDragStart(currentPos);
  };
  
  const updateLabelText = (index, text) => {
    const updatedLabels = [...labels];
    updatedLabels[index].text = text;
    setLabels(updatedLabels);
  };
  
  const deleteLabel = (index) => {
    const updatedLabels = labels.filter((_, i) => i !== index);
    setLabels(updatedLabels);
    
    // Update visibility state - remove deleted label and reindex
    const newVisibility = {};
    Object.keys(labelVisibility).forEach(key => {
      const labelIndex = parseInt(key);
      if (labelIndex < index) {
        // Keep labels before deleted one with same index
        newVisibility[labelIndex] = labelVisibility[labelIndex];
      } else if (labelIndex > index) {
        // Shift labels after deleted one down by 1
        newVisibility[labelIndex - 1] = labelVisibility[labelIndex];
      }
      // Skip the deleted label (labelIndex === index)
    });
    setLabelVisibility(newVisibility);
    
    setActiveLabel(null);
  };
  
  // Toggle visibility of individual label
  const toggleLabelVisibility = (index) => {
    setLabelVisibility(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };
  
  // Show all labels
  const showAllLabels = () => {
    const allVisible = {};
    labels.forEach((_, index) => {
      allVisible[index] = true;
    });
    setLabelVisibility(allVisible);
  };
  
  // Hide all labels
  const hideAllLabels = () => {
    const allHidden = {};
    labels.forEach((_, index) => {
      allHidden[index] = false;
    });
    setLabelVisibility(allHidden);
  };
  
  // Smart toggle all labels - if any are visible, hide all; if all are hidden, show all
  const toggleAllLabels = () => {
    // Don't do anything if there are no labels
    if (labels.length === 0) {
      return;
    }
    
    // Count how many labels are currently visible
    const visibleCount = labels.filter((_, index) => labelVisibility[index] !== false).length;
    
    // If any labels are visible, hide all; if all are hidden, show all
    if (visibleCount > 0) {
      hideAllLabels();
    } else {
      showAllLabels();
    }
  };
  
  // Delete all labels with confirmation
  const deleteAllLabels = () => {
    if (labels.length === 0) {
      setMessage({ type: 'error', text: 'No labels to delete' });
      return;
    }
    
    const confirmDelete = window.confirm(
      `Are you sure you want to delete all ${labels.length} labels? This action cannot be undone.`
    );
    
    if (confirmDelete) {
      setLabels([]);
      setLabelVisibility({});
      setActiveLabel(null);
      setMessage({ type: 'success', text: 'All labels deleted successfully' });
      
      // Clear message after 3 seconds
      setTimeout(() => {
        setMessage(null);
      }, 3000);
    }
  };
  
  // Export labels as TXT with proper filename handling
  const exportLabelsAsTxt = () => {
    if (!labels.length) {
      setMessage({ type: 'error', text: 'No labels to export' });
      return;
    }
    
    try {
      // Create content for txt file
      let content = '';
      
      // Format: x1,y1,x2,y2,x3,y3,x4,y4,text
      labels.forEach(label => {
        if (label.coordinates && label.coordinates.length === 8) {
          const coordStr = label.coordinates.join(',');
          content += `${coordStr},${label.text}\n`;
        }
      });
      
      // Create Blob
      const blob = new Blob([content], { type: 'text/plain' });
      
      // Create URL for download
      const url = URL.createObjectURL(blob);
      
      // Use proper base filename function
      const baseFileName = getBaseFileName();
      
      // Create element a for download
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseFileName}.txt`;
      document.body.appendChild(a);
      a.click();
      
      // Clean up
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 0);
      
      setMessage({ type: 'success', text: 'Labels exported successfully' });
      
      // Clear message after 3 seconds
      setTimeout(() => {
        setMessage(null);
      }, 3000);
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to export labels' });
    }
  };
  
  // Open file dialog to select txt file
  const handleImportClick = () => {
    fileInputRef.current.click();
  };
  
  // Import txt file
  const importLabelsFromTxt = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    
    setImporting(true);
    setMessage(null);
    
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        const content = e.target.result;
        const lines = content.split('\n').filter(line => line.trim() !== '');
        
        const importedLabels = [];
        
        // Format: x1,y1,x2,y2,x3,y3,x4,y4,text
        for (const line of lines) {
          const parts = line.split(',');
          
          // Check that there are at least 9 parts (8 coordinate numbers + 1 text)
          if (parts.length >= 9) {
            // First 8 are coordinates
            const coordinates = parts.slice(0, 8).map(Number);
            
            // The rest is text (may contain , in the text)
            const text = parts.slice(8).join(',');
            
            if (coordinates.length === 8) {
              importedLabels.push({
                coordinates,
                text,
                type: 'rect',
                source: 'imported'
              });
            }
          }
        }
        
        if (importedLabels.length > 0) {
          setLabels(importedLabels);
          
          // Initialize visibility state for imported labels (all visible)
          const initialVisibility = {};
          importedLabels.forEach((_, index) => {
            initialVisibility[index] = true;
          });
          setLabelVisibility(initialVisibility);
          
          setMessage({ type: 'success', text: `Imported ${importedLabels.length} labels successfully` });
        } else {
          setMessage({ type: 'error', text: 'No valid labels found in file' });
        }
      } catch (err) {
        setMessage({ type: 'error', text: 'Failed to parse labels file' });
      } finally {
        setImporting(false);
        // Clear input file value so same file can be selected again
        event.target.value = '';
      }
    };
    
    reader.onerror = () => {
      setMessage({ type: 'error', text: 'Failed to read file' });
      setImporting(false);
      event.target.value = '';
    };
    
    reader.readAsText(file);
  };
  
  const formatCoordinates = (coordinates) => {
    if (!coordinates || coordinates.length < 4) return 'Invalid coordinates';
    
    // Format coordinates as readable (x,y) pairs
    const points = [];
    for (let i = 0; i < coordinates.length; i += 2) {
      points.push(`(${coordinates[i]},${coordinates[i+1]})`);
    }
    
    return points.join(', ');
  };
  
  // Get rectangle coordinates from corner points
  const getRectFromCorners = (coords) => {
    if (!coords || coords.length < 8) return { x: 0, y: 0, width: 0, height: 0 };
    
    const xCoords = [coords[0], coords[2], coords[4], coords[6]];
    const yCoords = [coords[1], coords[3], coords[5], coords[7]];
    
    const minX = Math.min(...xCoords);
    const minY = Math.min(...yCoords);
    const width = Math.max(...xCoords) - minX;
    const height = Math.max(...yCoords) - minY;
    
    return { x: minX, y: minY, width, height };
  };
  
  // Mode toggle buttons
  const renderModeButtons = () => {
    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    const shortcutText = isMac ? 'Cmd+G' : 'Ctrl+G';
    const craftShortcutText = isMac ? 'Cmd+R' : 'Ctrl+R';
    
    return (
      <div className="flex space-x-2 mb-4">
        <button
          onClick={() => {
            setMode('select');
            setIsDrawing(false);
            setShowCrosshair(false); // Hide crosshair when switching to select mode
          }}
          className={`flex items-center px-3 py-1 rounded ${
            mode === 'select' ? 'bg-blue-600 text-white' : 'bg-gray-200'
          }`}
          title="Select Mode (ESC)"
        >
          <FaMousePointer className="mr-1" /> Select
        </button>
        <button
          onClick={() => {
            setMode('rect');
            setShowCrosshair(true); // Show crosshair when clicking Rectangle button
          }}
          className={`flex items-center px-3 py-1 rounded ${
            mode === 'rect' ? 'bg-blue-600 text-white' : 'bg-gray-200'
          }`}
          title={`Rectangle Mode (${shortcutText})`}
        >
          <FaPlus className="mr-1" /> Rectangle
        </button>
        
        {/* CRAFT Detection Button */}
        <button
          onClick={() => setShowCraftPanel(!showCraftPanel)}
          className={`flex items-center px-3 py-1 rounded ${
            showCraftPanel ? 'bg-purple-600 text-white' : 'bg-purple-200 text-purple-800'
          } ${!craftStatus?.model_loaded ? 'opacity-50' : ''}`}
          title={`CRAFT Detection (${craftShortcutText}) ${!craftStatus?.model_loaded ? '- No model loaded' : ''}`}
        >
          <FaRobot className="mr-1" /> CRAFT
          {craftStatus?.model_loaded && (
            <span className="ml-1 w-2 h-2 bg-green-400 rounded-full"></span>
          )}
        </button>
      </div>
    );
  };
  
  return (
    <div>
      <div className="mb-4">
        <div className="flex justify-between items-start mb-4">
          <h2 className="text-xl font-bold">Image Labeler</h2>
          
          <div className="flex flex-col items-end space-y-2">
            {/* Show message and filename */}
            <div className="flex items-center space-x-4">
              {message && (
                <div className={`px-3 py-1 rounded text-sm ${
                  message.type === 'success' ? 'bg-green-100 text-green-800' : 
                  message.type === 'warning' ? 'bg-yellow-100 text-yellow-800' :
                  'bg-red-100 text-red-800'
                }`}>
                  {message.text}
                </div>
              )}
              
              {/* Display original filename if available */}
              {originalFilename && (
                <div className="bg-gray-100 px-3 py-1 rounded text-sm">
                  <span className="text-gray-600">File: </span>
                  <span className="font-medium">{originalFilename}</span>
                </div>
              )}
            </div>
            
            {/* Show buttons */}
            <div className="flex items-center space-x-2">
              {/* Keyboard shortcuts help */}
              <div className="bg-blue-50 px-3 py-1 rounded text-xs text-blue-700 border border-blue-200">
                <span className="font-medium">Shortcuts:</span> {navigator.platform.toUpperCase().indexOf('MAC') >= 0 ? 'Cmd+G' : 'Ctrl+G'} (Rectangle) | {navigator.platform.toUpperCase().indexOf('MAC') >= 0 ? 'Cmd+R' : 'Ctrl+R'} (CRAFT) | {navigator.platform.toUpperCase().indexOf('MAC') >= 0 ? 'Cmd+H' : 'Ctrl+H'} (Toggle) | ESC (Select)
              </div>
              
              {/* Snap All button */}
              {image && labels.length > 0 && (
                <button 
                  onClick={snapAllBoundingBoxes}
                  disabled={snapping}
                  className={`px-4 py-2 rounded flex items-center text-sm font-medium transition-colors ${
                    snapping 
                      ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                      : 'bg-purple-600 hover:bg-purple-700 text-white shadow-sm'
                  }`}
                  title="Snap all bounding boxes"
                >
                  {snapping ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
                      Snapping...
                    </>
                  ) : (
                    <>
                      <FaDownload className="mr-2" /> Snap All
                    </>
                  )}
                </button>
              )}
              
              {/* Export and Import buttons */}
              {image && (
                <>
                  <button 
                    onClick={exportLabelsAsTxt}
                    disabled={!image || !labels.length}
                    className={`px-4 py-2 rounded flex items-center text-sm font-medium transition-colors ${
                      !image || !labels.length 
                        ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                        : 'bg-green-600 hover:bg-green-700 text-white shadow-sm'
                    }`}
                    title="Export labels as TXT file"
                  >
                    Export TXT
                  </button>
                  
                  <button 
                    onClick={handleImportClick}
                    disabled={!image || importing}
                    className={`px-4 py-2 rounded flex items-center text-sm font-medium transition-colors ${
                      !image || importing 
                        ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                        : 'bg-blue-500 hover:bg-blue-600 text-white shadow-sm'
                    }`}
                    title="Import labels from TXT file"
                  >
                    {importing ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
                        Importing...
                      </>
                    ) : (
                      <>
                        <FaUpload className="mr-2" /> Import TXT
                      </>
                    )}
                  </button>
                  
                  <input 
                    type="file"
                    ref={fileInputRef}
                    onChange={importLabelsFromTxt}
                    accept=".txt"
                    style={{ display: 'none' }}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      ) : image ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <div className="bg-white p-4 rounded shadow">
              {renderModeButtons()}
              {renderCraftPanel()}
              <div className="relative" ref={containerRef}>
                <img 
                  src={image.src} 
                  alt="Image to label" 
                  className="max-w-full block"
                  ref={imageRef}
                  onLoad={updateImageMetadata}
                  style={{ 
                    width: '100%', 
                    height: 'auto',
                    display: 'block'
                  }}
                />
                
                {/* SVG Overlay for drawing and annotations */}
                <svg 
                  ref={svgRef}
                  className={`absolute top-0 left-0 w-full h-full ${
                    mode === 'rect' ? 'cursor-none' : 'cursor-default'
                  }`}
                  style={{
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'auto'
                  }}
                  onClick={handleSvgBackgroundClick}
                  onMouseDown={mode === 'rect' ? handleSvgMouseDown : undefined}
                  onMouseMove={handleSvgMouseMove}
                  onMouseUp={mode === 'rect' ? handleSvgMouseUp : undefined}
                  onMouseEnter={handleSvgMouseEnter}
                  onMouseLeave={handleSvgMouseLeave}
                  preserveAspectRatio="none"
                  viewBox={imageMetadata ? `0 0 ${imageMetadata.displayWidth} ${imageMetadata.displayHeight}` : "0 0 100 100"}
                >
                  {/* Crosshair Lines */}
                  {showCrosshair && mode === 'rect' && !isDrawing && !resizing && !dragging && imageMetadata && (
                    <g className="crosshair" style={{ pointerEvents: 'none' }}>
                      {/* Vertical line */}
                      <line
                        x1={mousePosition.x}
                        y1={0}
                        x2={mousePosition.x}
                        y2={imageMetadata.displayHeight}
                        stroke="#FFFFFF"
                        strokeWidth={1}
                        opacity={0.8}
                      />
                      {/* Horizontal line */}
                      <line
                        x1={0}
                        y1={mousePosition.y}
                        x2={imageMetadata.displayWidth}
                        y2={mousePosition.y}
                        stroke="#FFFFFF"
                        strokeWidth={1}
                        opacity={0.8}
                      />
                      {/* Center dot */}
                      <circle
                        cx={mousePosition.x}
                        cy={mousePosition.y}
                        r={2}
                        fill="#FFFFFF"
                        opacity={0.8}
                      />
                    </g>
                  )}
                  
                  {/* Existing labels: rectangles */}
                  {labels.map((label, index) => {
                    // Check if this specific label should be visible
                    const isLabelVisible = labelVisibility[index] !== false; // Default to true if not set
                    
                    if (!label.coordinates || label.coordinates.length < 4 || !isLabelVisible) return null;
                    
                    const displayCoords = transformToDisplayCoords(label.coordinates);
                    
                    // Use different colors based on source
                    let color = COLORS[index % COLORS.length];
                    if (label.source === 'craft') {
                      color = '#9F7AEA'; // Purple for CRAFT
                    } else if (label.source === 'easyocr') {
                      color = '#4299E1'; // Blue for EasyOCR
                    } else if (label.source === 'manual') {
                      color = '#48BB78'; // Green for manual
                    }
                    
                    const { x, y, width, height } = getRectFromCorners(displayCoords);
                    
                    return (
                      <g key={index}>
                        <rect
                          x={x}
                          y={y}
                          width={width}
                          height={height}
                          fill={`${color}22`}
                          stroke={activeLabel === index ? '#00FF00' : color}
                          strokeWidth={activeLabel === index ? 3 : 2}
                          style={{ cursor: 'move' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveLabel(index);
                            scrollToLabel(index);
                          }}
                          onMouseDown={(e) => handleDragStart(e, index)}
                        />
                        
                        {/* Label source indicator */}
                        {label.source && (
                          <text
                            x={x + 2}
                            y={y - 2}
                            fontSize="10"
                            fill={color}
                            fontWeight="bold"
                            style={{ pointerEvents: 'none' }}
                          >
                            {label.source.toUpperCase()}
                          </text>
                        )}
                        
                        {/* Resize handles (shown only for active label) */}
                        {activeLabel === index && (
                          <>
                            {/* Top left */}
                            <circle 
                              cx={x} 
                              cy={y} 
                              r={5} 
                              fill="white" 
                              stroke="blue" 
                              strokeWidth={2}
                              style={{ cursor: 'nw-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'topLeft')}
                            />
                            
                            {/* Top right */}
                            <circle 
                              cx={x + width} 
                              cy={y} 
                              r={5} 
                              fill="white" 
                              stroke="blue" 
                              strokeWidth={2}
                              style={{ cursor: 'ne-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'topRight')}
                            />
                            
                            {/* Bottom right */}
                            <circle 
                              cx={x + width} 
                              cy={y + height} 
                              r={5} 
                              fill="white" 
                              stroke="blue" 
                              strokeWidth={2}
                              style={{ cursor: 'se-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'bottomRight')}
                            />
                            
                            {/* Bottom left */}
                            <circle 
                              cx={x} 
                              cy={y + height} 
                              r={5} 
                              fill="white" 
                              stroke="blue" 
                              strokeWidth={2}
                              style={{ cursor: 'sw-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'bottomLeft')}
                            />
                          </>
                        )}
                      </g>
                    );
                  })}
                  
                  {/* Currently drawing rectangle */}
                  {mode === 'rect' && isDrawing && (
                    <rect
                      x={Math.min(drawStartPoint.x, drawEndPoint.x)}
                      y={Math.min(drawStartPoint.y, drawEndPoint.y)}
                      width={Math.abs(drawEndPoint.x - drawStartPoint.x)}
                      height={Math.abs(drawEndPoint.y - drawStartPoint.y)}
                      fill="rgba(255, 0, 0, 0.1)"
                      stroke="#FF0000"
                      strokeWidth={2}
                    />
                  )}
                </svg>
              </div>
            </div>
          </div>
          <div className="md:col-span-1">
            <div className="bg-white p-4 rounded shadow">
              <div className="flex justify-between items-center mb-3">
                <h3 className="font-bold">Labels ({labels.length})</h3>
                <div className="flex space-x-1">
                  <button
                    onClick={showAllLabels}
                    className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200"
                    title="Show all labels"
                  >
                    <FaEye className="inline mr-1" /> All
                  </button>
                  <button
                    onClick={hideAllLabels}
                    className="text-xs px-2 py-1 bg-gray-100 text-gray-700 rounded hover:bg-gray-200"
                    title="Hide all labels"
                  >
                    <FaEyeSlash className="inline mr-1" /> All
                  </button>
                  {/* Delete all labels button */}
                  {labels.length > 0 && (
                    <button
                      onClick={deleteAllLabels}
                      className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                      title="Delete all labels"
                    >
                      <FaTrash className="inline mr-1" /> All
                    </button>
                  )}
                </div>
              </div>
              
              {/* Label count by source */}
              {labels.length > 0 && (
                <div className="mb-3 text-xs">
                  {(() => {
                    const sourceCount = {};
                    labels.forEach(label => {
                      const source = label.source || 'unknown';
                      sourceCount[source] = (sourceCount[source] || 0) + 1;
                    });
                    
                    return (
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(sourceCount).map(([source, count]) => (
                          <span
                            key={source}
                            className={`px-2 py-1 rounded-full text-xs ${
                              source === 'craft' ? 'bg-purple-100 text-purple-800' :
                              source === 'easyocr' ? 'bg-blue-100 text-blue-800' :
                              source === 'manual' ? 'bg-green-100 text-green-800' :
                              'bg-gray-100 text-gray-800'
                            }`}
                          >
                            {count} {source.toUpperCase()}
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
              
              {labels.length === 0 ? (
                <p className="text-gray-500">No labels detected</p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto" ref={labelListRef}>
                  {labels.map((label, index) => {
                    const isVisible = labelVisibility[index] !== false;
                    
                    // Get source-specific color
                    let sourceColor = COLORS[index % COLORS.length];
                    if (label.source === 'craft') {
                      sourceColor = '#9F7AEA';
                    } else if (label.source === 'easyocr') {
                      sourceColor = '#4299E1';
                    } else if (label.source === 'manual') {
                      sourceColor = '#48BB78';
                    }
                    
                    return (
                      <div 
                        key={index}
                        className={`p-2 border rounded transition-all ${
                          activeLabel === index ? 'border-green-500 bg-green-50' : ''
                        } ${!isVisible ? 'opacity-50' : ''}`}
                        onClick={() => setActiveLabel(index)}
                      >
                        <div className="flex justify-between items-center">
                          <div className="flex items-center space-x-2">
                            <div 
                              className="w-3 h-3 rounded"
                              style={{ backgroundColor: sourceColor }}
                            ></div>
                            <span className="font-medium text-sm">
                              Label {index + 1}
                            </span>
                            {label.source && (
                              <span className={`text-xs px-1 py-0.5 rounded ${
                                label.source === 'craft' ? 'bg-purple-100 text-purple-700' :
                                label.source === 'easyocr' ? 'bg-blue-100 text-blue-700' :
                                label.source === 'manual' ? 'bg-green-100 text-green-700' :
                                'bg-gray-100 text-gray-700'
                              }`}>
                                {label.source.toUpperCase()}
                              </span>
                            )}
                            {!isVisible && (
                              <span className="text-xs text-gray-500">(Hidden)</span>
                            )}
                          </div>
                          <div className="flex space-x-1">
                            {/* Visibility toggle button */}
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleLabelVisibility(index);
                              }}
                              className={`text-sm p-1 rounded ${
                                isVisible ? 'text-green-600 hover:text-green-800' : 'text-gray-400 hover:text-gray-600'
                              }`}
                              title={isVisible ? 'Hide this label' : 'Show this label'}
                            >
                              {isVisible ? <FaEye /> : <FaEyeSlash />}
                            </button>
                            {/* Snap button for each label */}
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                snapBoundingBox(index);
                              }}
                              disabled={snapping}
                              className={`text-sm p-1 rounded ${
                                snapping ? 'text-gray-400 cursor-not-allowed' : 'text-purple-600 hover:text-purple-800'
                              }`}
                              title="Snap this bounding box"
                            >
                              <FaCamera />
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteLabel(index);
                              }}
                              className="text-red-500 hover:text-red-700"
                            >
                              <FaTrash />
                            </button>
                          </div>
                        </div>
                        <input 
                          type="text"
                          value={label.text}
                          onChange={(e) => updateLabelText(index, e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="w-full mt-1 p-1 border rounded"
                        />
                        <div className="mt-2 text-xs text-gray-500 break-words">
                          <details>
                            <summary>Coordinates</summary>
                            <div className="mt-1 p-1 bg-gray-100 rounded">
                              {formatCoordinates(label.coordinates)}
                            </div>
                          </details>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex justify-center items-center h-64 bg-gray-100 rounded">
          <p className="text-gray-500">Select an image to label</p>
        </div>
      )}
      
      {/* Hidden canvas for image processing */}
      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  );
};

export default ImageLabeler;