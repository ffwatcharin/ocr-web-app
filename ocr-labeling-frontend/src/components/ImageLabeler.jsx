import { useState, useEffect, useRef } from 'react';
import api from '../utils/api';
import {
  fetchCraftStatus,
  processImage as processImageApi,
  loadLabelsForImage,
  runCraftDetectForLabeling
} from '../utils/api-labeling';
import { FaTrash, FaUpload, FaCamera, FaDownload, FaEye, FaEyeSlash } from 'react-icons/fa';
import JSZip from 'jszip';
import ModeButtons from './ModeButtons';
import CraftPanel from './CraftPanel';
import LabelsSidebar from './LabelsSidebar';
import ImageHeader from './ImageHeader';
import {
  formatCoordinates as formatCoordinatesUtil,
  getRectFromCorners as getRectFromCornersUtil,
  transformToDisplayCoords as transformToDisplayCoordsUtil,
  transformToOriginalCoords as transformToOriginalCoordsUtil
} from '../utils/labeling';
import useLabelEditor from '../hooks/useLabelEditor';
import useLabelerHotkeys from '../hooks/useLabelerHotkeys';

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
  const [selectedCraftModel, setSelectedCraftModel] = useState(null);
  const [craftConfig, setCraftConfig] = useState({
    textThreshold: 0.75,
    linkThreshold: 0.2,
    lowText: 0.5,
    canvasSize: 2240,
    magRatio: 1.75
  });
  
  // Reference detection states for storing original detection results
  const [referenceDetection, setReferenceDetection] = useState(null);
  const [showReference, setShowReference] = useState(false);
  const [referenceLabels, setReferenceLabels] = useState([]);
  
  const {
    mode,
    setMode,
    isDrawing,
    setIsDrawing,
    drawStartPoint,
    setDrawStartPoint,
    drawEndPoint,
    setDrawEndPoint,
    mousePosition,
    setMousePosition,
    showCrosshair,
    setShowCrosshair,
    resizing,
    setResizing,
    resizePoint,
    setResizePoint,
    dragging,
    setDragging,
    dragStart,
    setDragStart,
    svgRef,
    getMousePosition,
  } = useLabelEditor({
    getScaleFactors,
    scrollToLabel,
  });
  const imageRef = useRef(null);
  const containerRef = useRef(null);
  const fileInputRef = useRef(null);
  const canvasRef = useRef(null);
  const labelListRef = useRef(null);
  // Register hotkeys
  useLabelerHotkeys({
    labels,
    labelVisibility,
    craftStatus,
    craftProcessing,
    setMode,
    setIsDrawing,
    setShowCrosshair,
    toggleAllLabels,
    runCraftDetection,
    setActiveLabel,
  });
  
  // Constants for bounding box colors - Well-separated color palette
  const COLORS = [
    '#FF1744', // Bright Red
    '#00E676', // Bright Green  
    '#2196F3', // Bright Blue
    '#FF9800', // Bright Orange
    '#E91E63', // Bright Pink
    '#9C27B0', // Bright Purple
    '#00BCD4', // Bright Cyan
    '#FFEB3B', // Bright Yellow
    '#FF5722', // Deep Orange
    '#795548', // Brown
    '#607D8B', // Blue Grey
    '#4CAF50'  // Green
  ];

  // Color selection state to avoid similar colors
  const [colorIndex, setColorIndex] = useState(0);

  // Function to get a distinct color using cycling approach
  const getDistinctColor = () => {
    const color = COLORS[colorIndex % COLORS.length];
    setColorIndex(prev => prev + 1);
    return color;
  };

  // Function to reset color selection
  const resetColorSelection = () => {
    setColorIndex(0);
  };
  
  
  // Load CRAFT status on component mount
  useEffect(() => {
    loadCraftStatus();
  }, []);
  
  // Load CRAFT status
  async function loadCraftStatus() {
    try {
      const data = await fetchCraftStatus();
      setCraftStatus(data);
    } catch (error) {
      console.error('Error loading CRAFT status:', error);
      setCraftStatus({ 
        service_status: 'error', 
        model_loaded: false,
        message: 'CRAFT service unavailable'
      });
    }
  }
  
  async function runCraftDetection() {
    if (!imagePath) {
      setMessage({ type: 'error', text: 'No image loaded' });
      return;
    }
    
    setCraftProcessing(true);
    setMessage(null);
    
    try {
      console.log('=== CRAFT DETECTION START ===');
      console.log('Image Path:', imagePath);
      console.log('CRAFT Config:', craftConfig);
      console.log('Current Labels Count:', labels.length);
      
      const response = await runCraftDetectForLabeling(imagePath, craftConfig);
      
      console.log('=== CRAFT API RESPONSE ===');
      console.log('Success:', response.success);
      console.log('Status:', response.status);
      console.log('Raw Response:', response);
      
      if (response.success || response.status === 'success') {
        const detections = response.detections || [];
        console.log('=== DETECTIONS DATA ===');
        console.log('Detections Count:', detections.length);
        console.log('Sample Detection:', detections[0]);
        
        if (detections.length === 0) {
          setMessage({ type: 'warning', text: 'CRAFT detected 0 text regions' });
          setCraftProcessing(false);
          return;
        }
        
        // Clear existing labels first
        setLabels([]);
        setLabelVisibility({});
        
        // Reset color selection for CRAFT detection
        resetColorSelection();
        
        // Map CRAFT detections to labels
        const craftLabels = detections.map((detection, index) => {
          console.log(`Mapping Detection ${index}:`, detection);
          
          // Handle different coordinate formats
          let coordinates;
          if (detection.bbox && Array.isArray(detection.bbox)) {
            coordinates = detection.bbox;
          } else if (detection.coordinates) {
            coordinates = detection.coordinates;
          } else {
            console.warn(`Detection ${index} missing coordinates`);
            return null;
          }
          
          const label = {
            coordinates: coordinates,
            text: detection.text || `CRAFT_${index + 1}`,
            type: 'rect',
            source: 'craft',
            color: COLORS[index % COLORS.length]
          };
          
          console.log(`Created Label ${index}:`, label);
          return label;
        }).filter(label => label !== null);
        
        console.log('=== FINAL LABELS ===');
        console.log('CRAFT Labels Count:', craftLabels.length);
        console.log('All Labels:', craftLabels);
        
        // Set new labels
        setLabels(craftLabels);
        
        // Initialize visibility
        const initialVisibility = {};
        craftLabels.forEach((_, index) => {
          initialVisibility[index] = true;
        });
        setLabelVisibility(initialVisibility);
        
        // Store reference detection for future comparison
        setReferenceDetection({
          detections: detections,
          config: craftConfig,
          modelName: selectedCraftModel ? (selectedCraftModel.custom_name || selectedCraftModel.name) : 'CRAFT',
          timestamp: new Date().toISOString(),
          processingTime: response.processing_time
        });
        
        // Create reference labels for overlay display
        const refLabels = craftLabels.map((label, index) => ({
          ...label,
          color: '#FF6B6B', // Red color for reference
          opacity: 0.3,
          isReference: true
        }));
        setReferenceLabels(refLabels);
        
        console.log('=== STATE UPDATES ===');
        console.log('Labels Set:', craftLabels.length);
        console.log('Visibility Set:', initialVisibility);
        console.log('Reference Detection Stored:', referenceDetection);
        
        const modelName = selectedCraftModel ? (selectedCraftModel.custom_name || selectedCraftModel.name) : 'CRAFT';
        setMessage({ 
          type: 'success', 
          text: `${modelName} detected ${craftLabels.length} text regions in ${response.processing_time?.toFixed(0)}ms. Reference saved for comparison.` 
        });
        
        // Update CRAFT status
        await loadCraftStatus();
        
      } else {
        console.log('=== CRAFT FAILED ===');
        console.log('Error Message:', response.message);
        setMessage({ type: 'error', text: response.message || 'CRAFT detection failed' });
      }
      
    } catch (error) {
      console.log('=== CRAFT ERROR ===');
      console.error('Error:', error);
      console.error('Error Response:', error.response?.data);
      setMessage({ type: 'error', text: 'CRAFT detection failed: ' + error.message });
    } finally {
      setCraftProcessing(false);
      console.log('=== CRAFT DETECTION END ===');
      
      setTimeout(() => {
        setMessage(null);
      }, 5000);
    }
  }
  
  // Load image and existing labels (with CRAFT integration)
  useEffect(() => {
    if (imagePath) {
      // Reset color selection when loading new image
      resetColorSelection();
      
      // If we have processed results, use those
      if (processedResult) {
        console.log('=== PROCESSING EASYOCR RESULTS ===');
        console.log('Processed Result:', processedResult);
        console.log('Detections:', processedResult.detections);
        
        setImage({
          path: processedResult.image_path,
          src: processedResult.base64_image
        });
        
        // Store original filename from processedResult
        if (processedResult.original_filename) {
          setOriginalFilename(processedResult.original_filename);
        }
        
        const ocrLabels = processedResult.detections.map((detection, index) => ({
          coordinates: detection.coordinates,
          text: detection.text,
          type: 'rect',
          source: 'easyocr',
          color: COLORS[index % COLORS.length]
        }));
        
        console.log('Generated OCR Labels:', ocrLabels);
        setLabels(ocrLabels);
        
        // Store EasyOCR detection as reference
        setReferenceDetection({
          detections: processedResult.detections,
          config: { source: 'easyocr' },
          modelName: 'EasyOCR',
          timestamp: new Date().toISOString(),
          processingTime: 0
        });
        
        // Create reference labels for overlay display
        const refLabels = ocrLabels.map((label, index) => ({
          ...label,
          color: '#FF6B6B', // Red color for reference
          opacity: 0.3,
          isReference: true
        }));
        setReferenceLabels(refLabels);
        
        // Initialize visibility state for all labels (all visible by default)
        const initialVisibility = {};
        ocrLabels.forEach((_, index) => {
          initialVisibility[index] = true;
        });
        setLabelVisibility(initialVisibility);
        console.log('Label Visibility:', initialVisibility);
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

  // Hotkeys moved to hook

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
  
  async function loadImageAndLabels() {
    try {
      setLoading(true);
      setMessage(null);
      
      const response = await processImageApi(imagePath);
      
      // Set the image
      setImage({
        path: response.image_path,
        src: response.base64_image
      });
      
      // Store original filename from API response
      if (response.original_filename) {
        setOriginalFilename(response.original_filename);
      }
      
      // Reset color selection for new image
      resetColorSelection();
      
      // Now try to load existing labels
      try {
        const labelsResponse = await loadLabelsForImage(imagePath);
        if (labelsResponse.labels && labelsResponse.labels.length > 0) {
          // Add type property if it doesn't exist and assign distinct colors
          const typedLabels = labelsResponse.labels.map((label, index) => ({
            ...label,
            type: label.type || 'rect',
            source: label.source || 'manual',
            color: label.color || COLORS[index % COLORS.length] // Use existing color or assign from palette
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
        const ocrLabels = response.detections.map((detection, index) => ({
          coordinates: detection.coordinates,
          text: detection.text,
          type: 'rect',
          source: 'easyocr',
          color: COLORS[index % COLORS.length]
        }));
        
        setLabels(ocrLabels);
        
        // Store EasyOCR detection as reference
        setReferenceDetection({
          detections: response.detections,
          config: { source: 'easyocr' },
          modelName: 'EasyOCR',
          timestamp: new Date().toISOString(),
          processingTime: 0
        });
        
        // Create reference labels for overlay display
        const refLabels = ocrLabels.map((label, index) => ({
          ...label,
          color: '#FF6B6B', // Red color for reference
          opacity: 0.3,
          isReference: true
        }));
        setReferenceLabels(refLabels);
        
        // Initialize visibility state for OCR labels
        const initialVisibility = {};
        ocrLabels.forEach((_, index) => {
          initialVisibility[index] = true;
        });
        setLabelVisibility(initialVisibility);
        }
      } catch (labelErr) {
        // If loading labels fails, use EasyOCR detections
        const ocrLabels = response.detections.map((detection, index) => ({
          coordinates: detection.coordinates,
          text: detection.text,
          type: 'rect',
          source: 'easyocr',
          color: COLORS[index % COLORS.length]
        }));
        
        setLabels(ocrLabels);
        
        // Store EasyOCR detection as reference
        setReferenceDetection({
          detections: response.detections,
          config: { source: 'easyocr' },
          modelName: 'EasyOCR',
          timestamp: new Date().toISOString(),
          processingTime: 0
        });
        
        // Create reference labels for overlay display
        const refLabels = ocrLabels.map((label, index) => ({
          ...label,
          color: '#FF6B6B', // Red color for reference
          opacity: 0.3,
          isReference: true
        }));
        setReferenceLabels(refLabels);
        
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
  }

  // Get scale factors with safety checks (function declaration for hoisting)
  function getScaleFactors() {
    if (!imageMetadata || !imageMetadata.width || !imageMetadata.height || 
        !imageMetadata.displayWidth || !imageMetadata.displayHeight) {
      return { scaleX: 1, scaleY: 1 };
    }
    const scaleX = imageMetadata.displayWidth / imageMetadata.width;
    const scaleY = imageMetadata.displayHeight / imageMetadata.height;
    if (!isFinite(scaleX) || !isFinite(scaleY) || scaleX <= 0 || scaleY <= 0) {
      return { scaleX: 1, scaleY: 1 };
    }
    return { scaleX, scaleY };
  }
  
  // Transform coordinate helpers (wrapping utils with current scale)
  const transformToDisplayCoords = (coords) => {
    const { scaleX, scaleY } = getScaleFactors();
    return transformToDisplayCoordsUtil(coords, scaleX, scaleY);
  };
  const transformToOriginalCoords = (coords) => {
    const { scaleX, scaleY } = getScaleFactors();
    return transformToOriginalCoordsUtil(coords, scaleX, scaleY);
  };

  // Function to scroll to selected label in sidebar (function declaration for hoisting)
  function scrollToLabel(labelIndex) {
    if (labelListRef.current) {
      const labelElement = labelListRef.current.children[labelIndex];
      if (labelElement) {
        labelElement.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'nearest' 
        });
      }
    }
  }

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
  
  // CRAFT panel now in separate component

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
  
  // getMousePosition provided by hook
  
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
            source: 'manual',
            color: getDistinctColor()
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
  
  // Show all labels (function declaration for hoisting)
  function showAllLabels() {
    const allVisible = {};
    labels.forEach((_, index) => {
      allVisible[index] = true;
    });
    setLabelVisibility(allVisible);
  }
  
  // Hide all labels (function declaration for hoisting)
  function hideAllLabels() {
    const allHidden = {};
    labels.forEach((_, index) => {
      allHidden[index] = false;
    });
    setLabelVisibility(allHidden);
  }
  
  // Smart toggle all labels (function declaration for hoisting)
  function toggleAllLabels() {
    if (labels.length === 0) return;
    const visibleCount = labels.filter((_, index) => labelVisibility[index] !== false).length;
    if (visibleCount > 0) hideAllLabels(); else showAllLabels();
  }
  
  // Toggle reference detection display
  const toggleReferenceDisplay = () => {
    setShowReference(!showReference);
  };
  
  // Clear reference detection
  const clearReferenceDetection = () => {
    setReferenceDetection(null);
    setReferenceLabels([]);
    setShowReference(false);
    setMessage({ type: 'info', text: 'Reference detection cleared' });
    setTimeout(() => setMessage(null), 3000);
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
          // Reset color selection for imported labels
          resetColorSelection();
          
          // Assign distinct colors to imported labels
          const coloredLabels = importedLabels.map((label, index) => ({
            ...label,
            color: COLORS[index % COLORS.length]
          }));
          
          setLabels(coloredLabels);
          
          // Initialize visibility state for imported labels (all visible)
          const initialVisibility = {};
          coloredLabels.forEach((_, index) => {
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
  
  // Re-exported utils for local JSX usage
  const formatCoordinates = formatCoordinatesUtil;
  const getRectFromCorners = getRectFromCornersUtil;
  
  // Mode buttons now in separate component
  
  return (
    <div>
      <ImageHeader
        originalFilename={originalFilename}
        message={message}
        isMac={navigator.platform.toUpperCase().indexOf('MAC') >= 0}
        snapping={snapping}
        image={image}
        labels={labels}
        onSnapAll={snapAllBoundingBoxes}
        onExportTxt={exportLabelsAsTxt}
        onImportClick={handleImportClick}
        importing={importing}
        fileInputRef={fileInputRef}
        onImportChange={importLabelsFromTxt}
      />
      
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      ) : image ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <div className="bg-white p-4 rounded shadow">
              <ModeButtons
                mode={mode}
                setMode={setMode}
                setIsDrawing={setIsDrawing}
                setShowCrosshair={setShowCrosshair}
                showCraftPanel={showCraftPanel}
                setShowCraftPanel={setShowCraftPanel}
                craftStatus={craftStatus}
              />
              <CraftPanel
                showCraftPanel={showCraftPanel}
                setShowCraftPanel={setShowCraftPanel}
                craftStatus={craftStatus}
                craftConfig={craftConfig}
                setCraftConfig={setCraftConfig}
                runCraftDetection={runCraftDetection}
                craftProcessing={craftProcessing}
                loadCraftStatus={loadCraftStatus}
                imagePath={imagePath}
                referenceDetection={referenceDetection}
                showReference={showReference}
                toggleReferenceDisplay={toggleReferenceDisplay}
                clearReferenceDetection={clearReferenceDetection}
              />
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
                        strokeWidth={2}
                        opacity={0.9}
                      />
                      {/* Horizontal line */}
                      <line
                        x1={0}
                        y1={mousePosition.y}
                        x2={imageMetadata.displayWidth}
                        y2={mousePosition.y}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                        opacity={0.9}
                      />
                      {/* Center dot */}
                      <circle
                        cx={mousePosition.x}
                        cy={mousePosition.y}
                        r={3}
                        fill="#FFFFFF"
                        opacity={0.9}
                      />
                    </g>
                  )}
                  
                  {/* Reference labels: rectangles (shown when showReference is true) */}
                  {showReference && referenceLabels.map((label, index) => {
                    if (!label.coordinates || label.coordinates.length < 4) return null;
                    
                    const displayCoords = transformToDisplayCoords(label.coordinates);
                    const { x, y, width, height } = getRectFromCorners(displayCoords);
                    
                    return (
                      <g key={`ref-${index}`}>
                        <rect
                          x={x}
                          y={y}
                          width={width}
                          height={height}
                          fill={`${label.color}30`}
                          stroke={label.color}
                          strokeWidth={1.5}
                          strokeDasharray="8,4"
                          style={{ 
                            pointerEvents: 'none',
                            opacity: 1.0
                          }}
                        />
                      </g>
                    );
                  })}
                  
                  {/* Existing labels: rectangles */}
                  {labels.map((label, index) => {
                    // Check if this specific label should be visible
                    const isLabelVisible = labelVisibility[index] !== false; // Default to true if not set
                    
                    if (!label.coordinates || label.coordinates.length < 4 || !isLabelVisible) return null;
                    
                    const displayCoords = transformToDisplayCoords(label.coordinates);
                             

                    let color = label.color || '#FF0000';

                    
                    const { x, y, width, height } = getRectFromCorners(displayCoords);
                  

                    return (
                      <g key={index}>
                        <rect
                          x={x}
                          y={y}
                          width={width}
                          height={height}
                          fill={`${color}40`}
                          stroke={activeLabel === index ? '#00FF00' : color}
                          strokeWidth={activeLabel === index ? 2.5 : 2}
                          strokeDasharray={activeLabel === index ? '5,3' : '0'}
                          style={{ 
                            cursor: 'move',
                            filter: activeLabel === index ? 'drop-shadow(0 0 6px rgba(0,255,0,0.6))' : `drop-shadow(0 0 3px ${color}80)`
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveLabel(index);
                            scrollToLabel(index);
                          }}
                          onMouseDown={(e) => handleDragStart(e, index)}
                        />
                      
                        
                        {/* Resize handles (shown only for active label) */}
                        {activeLabel === index && (
                          <>
                            {/* Top left */}
                            <circle 
                              cx={x} 
                              cy={y} 
                              r={3} 
                              fill="white" 
                              stroke="#1E40AF" 
                              strokeWidth={1.5}
                              style={{ cursor: 'nw-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'topLeft')}
                            />
                            
                            {/* Top right */}
                            <circle 
                              cx={x + width} 
                              cy={y} 
                              r={3} 
                              fill="white" 
                              stroke="#1E40AF" 
                              strokeWidth={1.5}
                              style={{ cursor: 'ne-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'topRight')}
                            />
                            
                            {/* Bottom right */}
                            <circle 
                              cx={x + width} 
                              cy={y + height} 
                              r={3} 
                              fill="white" 
                              stroke="#1E40AF" 
                              strokeWidth={1.5}
                              style={{ cursor: 'se-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'bottomRight')}
                            />
                            
                            {/* Bottom left */}
                            <circle 
                              cx={x} 
                              cy={y + height} 
                              r={3} 
                              fill="white" 
                              stroke="#1E40AF" 
                              strokeWidth={1.5}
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
                      fill="rgba(255, 0, 0, 0.2)"
                      stroke="#DC2626"
                      strokeWidth={3}
                    />
                  )}
                </svg>
              </div>
            </div>
          </div>
          <div className="md:col-span-1">
            <LabelsSidebar
              labels={labels}
              activeLabel={activeLabel}
              setActiveLabel={setActiveLabel}
              labelVisibility={labelVisibility}
              toggleLabelVisibility={toggleLabelVisibility}
              snapBoundingBox={snapBoundingBox}
              snapping={snapping}
              deleteLabel={deleteLabel}
              updateLabelText={updateLabelText}
              formatCoordinates={formatCoordinates}
              showAllLabels={showAllLabels}
              hideAllLabels={hideAllLabels}
              deleteAllLabels={deleteAllLabels}
              labelListRef={labelListRef}
              COLORS={COLORS}
              craftModelInfo={selectedCraftModel}
            />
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