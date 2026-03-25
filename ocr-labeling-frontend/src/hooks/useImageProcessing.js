import { useState, useEffect, useRef } from 'react';
import { processImage as processImageApi, loadLabelsForImage } from '../utils/api-labeling';

// Global cache for processed images
const imageProcessingCache = new Map();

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
      
      // Check cache first
      if (imageProcessingCache.has(imagePath)) {
        console.log('Using cached result for:', imagePath);
        const cachedResponse = imageProcessingCache.get(imagePath);

        console.log('DEBUG - Cached response:', {
          hasDetections: !!cachedResponse.detections,
          detectionsCount: cachedResponse.detections?.length,
          firstDetection: cachedResponse.detections?.[0],
          allKeys: Object.keys(cachedResponse)
        });

        setImage({
          path: cachedResponse.image_path,
          src: cachedResponse.base64_image
        });

        if (cachedResponse.original_filename) {
          setOriginalFilename(cachedResponse.original_filename);
        }

        try {
          const labelsResponse = await loadLabelsForImage(imagePath);
          if (labelsResponse.labels && labelsResponse.labels.length > 0) {
            console.log('DEBUG - Using saved labels from database:', labelsResponse.labels.length);
            onLabelsLoaded(labelsResponse.labels);
          } else {
            console.log('DEBUG - Using detections from cache:', cachedResponse.detections?.length);
            // Convert detections coordinates to flat array format
            const normalizedDetections = cachedResponse.detections?.map(detection => {
              if (detection.coordinates) {
                // Flatten nested array [[x1,y1],[x2,y2],...] to [x1,y1,x2,y2,...]
                const flatCoords = Array.isArray(detection.coordinates[0])
                  ? detection.coordinates.flat()
                  : detection.coordinates;
                return { ...detection, coordinates: flatCoords };
              }
              return detection;
            });
            onLabelsLoaded(normalizedDetections, 'easyocr');
          }
        } catch (labelErr) {
          console.log('DEBUG - Error loading labels, using detections:', labelErr.message);
          // Convert detections coordinates to flat array format
          const normalizedDetections = cachedResponse.detections?.map(detection => {
            if (detection.coordinates) {
              // Flatten nested array [[x1,y1],[x2,y2],...] to [x1,y1,x2,y2,...]
              const flatCoords = Array.isArray(detection.coordinates[0])
                ? detection.coordinates.flat()
                : detection.coordinates;
              return { ...detection, coordinates: flatCoords };
            }
            return detection;
          });
          onLabelsLoaded(normalizedDetections, 'easyocr');
        }
        
        setLoading(false);
        return;
      }
      
      console.log('Processing image (not cached):', imagePath);
      const response = await processImageApi(imagePath);
      
      // Cache the result
      imageProcessingCache.set(imagePath, response);
      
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
          // Convert detections coordinates to flat array format
          const normalizedDetections = response.detections?.map(detection => {
            if (detection.coordinates) {
              // Flatten nested array [[x1,y1],[x2,y2],...] to [x1,y1,x2,y2,...]
              const flatCoords = Array.isArray(detection.coordinates[0])
                ? detection.coordinates.flat()
                : detection.coordinates;
              return { ...detection, coordinates: flatCoords };
            }
            return detection;
          });
          onLabelsLoaded(normalizedDetections, 'easyocr');
        }
      } catch (labelErr) {
        // Convert detections coordinates to flat array format
        const normalizedDetections = response.detections?.map(detection => {
          if (detection.coordinates) {
            // Flatten nested array [[x1,y1],[x2,y2],...] to [x1,y1,x2,y2,...]
            const flatCoords = Array.isArray(detection.coordinates[0])
              ? detection.coordinates.flat()
              : detection.coordinates;
            return { ...detection, coordinates: flatCoords };
          }
          return detection;
        });
        onLabelsLoaded(normalizedDetections, 'easyocr');
      }
      
    } catch (err) {
      console.error('Error in loadImageAndLabels:', err);
      console.error('Error details:', err.response?.data || err.message);
      throw new Error(`Failed to process image: ${err.response?.data?.detail || err.message}`);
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

  // Function to clear cache for a specific image or all images
  const clearCache = (path = null) => {
    if (path) {
      imageProcessingCache.delete(path);
      console.log('Cleared cache for:', path);
    } else {
      imageProcessingCache.clear();
      console.log('Cleared all image processing cache');
    }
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
    processEasyOCRResults,
    clearCache
  };
};
