import { useState, useEffect } from 'react';
import { fetchCraftStatus, runCraftDetectForLabeling } from '../utils/api-labeling';

export const useCraftDetection = () => {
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
  
  const [referenceDetection, setReferenceDetection] = useState(null);
  const [showReference, setShowReference] = useState(false);
  const [referenceLabels, setReferenceLabels] = useState([]);

  useEffect(() => {
    loadCraftStatus();
  }, []);

  const loadCraftStatus = async () => {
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
  };

  const runCraftDetection = async (imagePath, onLabelsLoaded, onMessage) => {
    if (!imagePath) {
      onMessage({ type: 'error', text: 'No image loaded' });
      return;
    }
    
    setCraftProcessing(true);
    onMessage(null);
    
    try {
      console.log('=== CRAFT DETECTION START ===');
      console.log('Image Path:', imagePath);
      console.log('CRAFT Config:', craftConfig);
      
      const response = await runCraftDetectForLabeling(imagePath, craftConfig);
      
      console.log('=== CRAFT API RESPONSE ===');
      console.log('Success:', response.success);
      console.log('Status:', response.status);
      
      if (response.success || response.status === 'success') {
        const detections = response.detections || [];
        
        if (detections.length === 0) {
          onMessage({ type: 'warning', text: 'CRAFT detected 0 text regions' });
          setCraftProcessing(false);
          return;
        }
        
        const craftLabels = detections.map((detection, index) => {
          let coordinates;
          if (detection.bbox && Array.isArray(detection.bbox)) {
            coordinates = detection.bbox;
          } else if (detection.coordinates) {
            coordinates = detection.coordinates;
          } else {
            console.warn(`Detection ${index} missing coordinates`);
            return null;
          }
          
          return {
            coordinates: coordinates,
            text: detection.text || `CRAFT_${index + 1}`,
            type: 'rect',
            source: 'craft'
          };
        }).filter(label => label !== null);
        
        onLabelsLoaded(craftLabels);
        
        setReferenceDetection({
          detections: detections,
          config: craftConfig,
          modelName: selectedCraftModel ? (selectedCraftModel.custom_name || selectedCraftModel.name) : 'CRAFT',
          timestamp: new Date().toISOString(),
          processingTime: response.processing_time
        });
        
        const refLabels = craftLabels.map((label, index) => ({
          ...label,
          color: '#FF6B6B',
          opacity: 0.3,
          isReference: true
        }));
        setReferenceLabels(refLabels);
        
        const modelName = selectedCraftModel ? (selectedCraftModel.custom_name || selectedCraftModel.name) : 'CRAFT';
        onMessage({ 
          type: 'success', 
          text: `${modelName} detected ${craftLabels.length} text regions in ${response.processing_time?.toFixed(0)}ms. Reference saved for comparison.` 
        });
        
        await loadCraftStatus();
        
      } else {
        onMessage({ type: 'error', text: response.message || 'CRAFT detection failed' });
      }
      
    } catch (error) {
      console.error('CRAFT Error:', error);
      onMessage({ type: 'error', text: 'CRAFT detection failed: ' + error.message });
    } finally {
      setCraftProcessing(false);
      
      setTimeout(() => {
        onMessage(null);
      }, 5000);
    }
  };

  const toggleReferenceDisplay = () => {
    setShowReference(!showReference);
  };

  const clearReferenceDetection = () => {
    setReferenceDetection(null);
    setReferenceLabels([]);
    setShowReference(false);
  };

  const createReferenceLabels = (labels) => {
    const refLabels = labels.map((label, index) => ({
      ...label,
      color: '#FF6B6B',
      opacity: 0.3,
      isReference: true
    }));
    setReferenceLabels(refLabels);
  };

  return {
    craftStatus,
    craftProcessing,
    showCraftPanel,
    setShowCraftPanel,
    selectedCraftModel,
    setSelectedCraftModel,
    craftConfig,
    setCraftConfig,
    referenceDetection,
    setReferenceDetection,
    showReference,
    referenceLabels,
    loadCraftStatus,
    runCraftDetection,
    toggleReferenceDisplay,
    clearReferenceDetection,
    createReferenceLabels
  };
};
