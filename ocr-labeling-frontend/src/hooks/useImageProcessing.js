import { useState, useEffect, useRef } from 'react';
import { processImage as processImageApi, loadLabelsForImage } from '../utils/api-labeling';

export const useImageProcessing = (imagePath, processedResult) => {
  const [loading, setLoading] = useState(false);
  const [image, setImage] = useState(null);
  const [imageMetadata, setImageMetadata] = useState(null);
  const [originalFilename, setOriginalFilename] = useState(null);
  
  const imageRef = useRef(null);
  const containerRef = useRef(null);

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
      requestAnimationFrame(() => {
        updateImageMetadata();
      });
    };
    
    const observer = new ResizeObserver(updateOnResize);
    observer.observe(imageRef.current);
    
    window.addEventListener('resize', updateOnResize);
    
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateOnResize);
    };
  }, [image]);

  const updateImageMetadata = () => {
    const img = imageRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;
    
    const rect = img.getBoundingClientRect();
    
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

  const loadImageAndLabels = async (onLabelsLoaded) => {
    try {
      setLoading(true);
      
      const response = await processImageApi(imagePath);
      
      setImage({
        path: response.image_path,
        src: response.base64_image
      });
      
      if (response.original_filename) {
        setOriginalFilename(response.original_filename);
      }
      
      try {
        const labelsResponse = await loadLabelsForImage(imagePath);
        if (labelsResponse.labels && labelsResponse.labels.length > 0) {
          onLabelsLoaded(labelsResponse.labels);
        } else {
          onLabelsLoaded(response.detections, 'easyocr');
        }
      } catch (labelErr) {
        onLabelsLoaded(response.detections, 'easyocr');
      }
      
    } catch (err) {
      throw new Error('Failed to process image');
    } finally {
      setLoading(false);
    }
  };

  const processEasyOCRResults = (processedResult) => {
    setImage({
      path: processedResult.image_path,
      src: processedResult.base64_image
    });
    
    if (processedResult.original_filename) {
      setOriginalFilename(processedResult.original_filename);
    }
    
    return processedResult.detections;
  };

  return {
    loading,
    image,
    imageMetadata,
    originalFilename,
    imageRef,
    containerRef,
    updateImageMetadata,
    loadImageAndLabels,
    processEasyOCRResults
  };
};
