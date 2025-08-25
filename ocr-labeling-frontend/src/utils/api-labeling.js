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

// ในไฟล์ api-labeling.js แทนที่ฟังก์ชัน runCraftDetectForLabeling ด้วย:

export const runCraftDetectForLabeling = async (imagePath, craftConfig) => {
  try {
    console.log('=== API CALL START ===');
    console.log('Image Path:', imagePath);
    console.log('Config:', craftConfig);
    
    let imageBlob;
    
    if (imagePath.startsWith('database://')) {
      console.log('Getting image from database...');
      // Handle database URL - get image from backend
      const imageId = imagePath.replace('database://', '');
      const imageResponse = await api.get(`/images/${imageId}/data`);
      const imageData = imageResponse.data;
      
      console.log('Database response:', imageData);
      
      // Convert base64 to blob
      const base64Response = await fetch(`data:${imageData.mime_type};base64,${imageData.base64_data}`);
      imageBlob = await base64Response.blob();
      
      console.log('Image blob created:', imageBlob.size, 'bytes');
    } else {
      console.log('Getting image from file path...');
      // Handle regular file path
      const imageResponse = await fetch(imagePath);
      imageBlob = await imageResponse.blob();
      
      console.log('Image blob from path:', imageBlob.size, 'bytes');
    }
    
    const formData = new FormData();
    formData.append('image', imageBlob, 'image.jpg');
    formData.append('text_threshold', craftConfig.textThreshold);
    formData.append('link_threshold', craftConfig.linkThreshold);
    formData.append('low_text', craftConfig.lowText);
    formData.append('canvas_size', craftConfig.canvasSize);
    formData.append('mag_ratio', craftConfig.magRatio);
    formData.append('cuda', false);
    
    console.log('FormData prepared, sending request...');
    
    const response = await api.post('/craft/detect-single', formData);
    
    console.log('=== API RESPONSE ===');
    console.log('Status:', response.status);
    console.log('Data:', response.data);
    
    // Transform response to match expected format
    const transformedResponse = {
      success: response.data.status === 'success',
      status: response.data.status,
      detections: response.data.detections?.map(detection => ({
        coordinates: detection.bbox || detection.coordinates,
        bbox: detection.bbox || detection.coordinates,
        text: detection.text || '',
        confidence: detection.confidence || 0
      })) || [],
      processing_time: response.data.processing_time,
      model_path: response.data.model_info?.model_path,
      model_name: response.data.model_info?.name
    };
    
    console.log('=== TRANSFORMED RESPONSE ===');
    console.log('Transformed:', transformedResponse);
    
    return transformedResponse;
  } catch (error) {
    console.log('=== API ERROR ===');
    console.error('Error in runCraftDetectForLabeling:', error);
    console.error('Error response:', error.response?.data);
    
    return {
      success: false,
      status: 'error',
      detections: [],
      message: error.response?.data?.detail || error.message
    };
  }
};