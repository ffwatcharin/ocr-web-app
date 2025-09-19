import { useState } from 'react';
import FolderBrowser from '../components/FolderBrowser';
import ImageLabeler from '../components/ImageLabeler';
import BatchProcessButton from '../components/BatchProcessButton';

const LabelOCR = () => {
  const [currentPath, setCurrentPath] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [uploadedImages, setUploadedImages] = useState([]);
  const [processedResults, setProcessedResults] = useState({});

  const handleImageSelect = (imagePath) => {
    setSelectedImage(imagePath);
  };

  const handlePathChange = (path) => {
    setCurrentPath(path);
  };

  const handleImagesUpload = (images) => {
    setUploadedImages(images);
    if (images.length > 0 && !selectedImage) {
      setSelectedImage(images[0].path);
    }
  };

  const handleProcessComplete = (results) => {
    console.log('=== HANDLE PROCESS COMPLETE ===');
    console.log('Results:', results);
    
    // Create object that stores results for each image using image_path as key
    const processedMap = {};
    results.forEach(result => {
      console.log('Processing result:', result);
      if (result.success) {
        processedMap[result.image_path] = result;
      }
    });
    
    console.log('Processed Map:', processedMap);
    setProcessedResults(processedMap);
    
    // If currently viewing image has results, update the display
    if (selectedImage && processedMap[selectedImage]) {
      console.log('Current selected image has results:', selectedImage);
      // Update display (will be handled by ImageLabeler component)
    } else {
      console.log('No results for selected image:', selectedImage);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div className="md:col-span-1 bg-white p-4 rounded shadow">
        <h2 className="text-xl font-bold mb-4">Upload Images</h2>
        <FolderBrowser 
          onPathChange={handlePathChange} 
          onImageSelect={handleImageSelect}
          onImagesUpload={handleImagesUpload}
        />
        
        {uploadedImages.length > 0 && (
          <BatchProcessButton 
            images={uploadedImages}
            onProcessComplete={handleProcessComplete}
          />
        )}
      </div>
      <div className="md:col-span-3 bg-white p-4 rounded shadow">
        {selectedImage ? (
          <ImageLabeler 
            imagePath={selectedImage} 
            processedResult={processedResults[selectedImage]}
          />
        ) : (
          <div className="flex items-center justify-center h-64 bg-gray-100 rounded">
            <p className="text-gray-500">Upload images to start labeling</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default LabelOCR;