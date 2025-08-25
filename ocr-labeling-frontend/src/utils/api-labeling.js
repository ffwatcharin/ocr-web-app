import api from './api';

export const fetchCraftStatus = async () => {
  const response = await api.get('/craft/status');
  return response.data;
};

export const processImage = async (imagePath) => {
  const formData = new FormData();
  formData.append('image_path', imagePath);
  const response = await api.post('/process-image', formData);
  return response.data;
};

export const loadLabelsForImage = async (imagePath) => {
  const response = await api.get(`/load-labels/${imagePath}`);
  return response.data;
};

export const runCraftDetectForLabeling = async (imagePath, craftConfig) => {
  try {
    let imageBlob;
    
    if (imagePath.startsWith('database://')) {
      // Handle database URL - get image from backend
      const imageId = imagePath.replace('database://', '');
      const imageResponse = await api.get(`/images/${imageId}/data`);
      const imageData = imageResponse.data;
      
      // Convert base64 to blob
      const base64Response = await fetch(`data:${imageData.mime_type};base64,${imageData.base64_data}`);
      imageBlob = await base64Response.blob();
    } else {
      // Handle regular file path
      const imageResponse = await fetch(imagePath);
      imageBlob = await imageResponse.blob();
    }
    
    const formData = new FormData();
    formData.append('image', imageBlob, 'image.jpg');
    formData.append('text_threshold', craftConfig.textThreshold);
    formData.append('link_threshold', craftConfig.linkThreshold);
    formData.append('low_text', craftConfig.lowText);
    formData.append('canvas_size', craftConfig.canvasSize);
    formData.append('mag_ratio', craftConfig.magRatio);
    formData.append('cuda', false);
    
    const response = await api.post('/craft/detect-single', formData);
    return response.data;
  } catch (error) {
    console.error('Error in runCraftDetectForLabeling:', error);
    throw error;
  }
};


