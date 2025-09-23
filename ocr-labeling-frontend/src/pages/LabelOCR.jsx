import { useState } from 'react';
import FolderBrowser from '../components/FolderBrowser';
import ImageLabeler from '../components/ImageLabeler';
import ThaiTokenizer from '../components/ThaiTokenizer';

const LabelOCR = () => {
  const [currentPath, setCurrentPath] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [uploadedImages, setUploadedImages] = useState([]);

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


  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div className="md:col-span-1 bg-white p-4 rounded shadow">
        <h2 className="text-xl font-bold mb-4">Upload Images</h2>
        <FolderBrowser 
          onPathChange={handlePathChange} 
          onImageSelect={handleImageSelect}
          onImagesUpload={handleImagesUpload}
          selectedImage={selectedImage}
        />
        
        <ThaiTokenizer />
      </div>
      <div className="md:col-span-3 bg-white p-4 rounded shadow">
        {selectedImage ? (
          <ImageLabeler 
            imagePath={selectedImage} 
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