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
    // สร้าง object ที่เก็บผลลัพธ์ของแต่ละรูปโดยใช้ image_path เป็น key
    const processedMap = {};
    results.forEach(result => {
      if (result.success) {
        processedMap[result.image_path] = result;
      }
    });
    
    setProcessedResults(processedMap);
    
    // ถ้ารูปที่กำลังดูอยู่มีผลลัพธ์ ให้อัปเดตการแสดงผล
    if (selectedImage && processedMap[selectedImage]) {
      // อัปเดตการแสดงผล (จะถูกจัดการโดย ImageLabeler component)
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div className="md:col-span-1 bg-white p-4 rounded shadow">
        <h2 className="text-xl font-bold mb-4">อัปโหลดรูปภาพ</h2>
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
            <p className="text-gray-500">อัปโหลดรูปภาพเพื่อติด Label</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default LabelOCR;