import { useState } from 'react';
import { FaUpload, FaImage, FaCheck, FaTrash } from 'react-icons/fa';
import api from '../utils/api';

const FolderBrowser = ({ onPathChange, onImageSelect, onImagesUpload, selectedImage }) => {
  const [uploadedImages, setUploadedImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const handleFilesChange = async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setLoading(true);
    setError(null);
    setSuccess(false);
    setUploadProgress(0);

    const totalFiles = files.length;
    let uploadedCount = 0;
    const newUploadedImages = [];
    let directoryPath = '';

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      
      // Check if the file is an image
      if (!file.type.match('image.*')) {
        continue;
      }

      try {
        // Create FormData to send the file
        const formData = new FormData();
        formData.append('file', file);

        // Upload the file to the server
        const response = await api.post('/upload-image', formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        });

        // Get the uploaded file path
        const imagePath = response.data.file_path;
        newUploadedImages.push({
          name: file.name,
          path: imagePath
        });

        // Extract directory for dataset splitting (use first image's directory)
        if (i === 0) {
          const lastSlashIndex = imagePath.lastIndexOf('/');
          if (lastSlashIndex !== -1 && onPathChange) {
            directoryPath = imagePath.substring(0, lastSlashIndex);
            onPathChange(directoryPath);
          }
        }

        // Update the first image for labeling
        if (i === 0 && onImageSelect) {
          onImageSelect(imagePath);
        }

        uploadedCount++;
        setUploadProgress(Math.round((uploadedCount / totalFiles) * 100));
      } catch (err) {
        setError('Unable to upload images');
      }
    }

    setUploadedImages(newUploadedImages);
    setLoading(false);
    
    // Call callback to notify parent component
    if (onImagesUpload) {
      onImagesUpload(newUploadedImages);
    }
    
    if (uploadedCount > 0) {
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
      }, 3000);
    } else {
      setError('Unable to upload images');
    }
  };

  const selectImage = (imagePath) => {
    if (onImageSelect) {
      onImageSelect(imagePath);
    }
  };

  const removeImage = (index) => {
    const newImages = [...uploadedImages];
    newImages.splice(index, 1);
    setUploadedImages(newImages);
    
    // If we removed the last image, select nothing
    if (newImages.length === 0 && onImageSelect) {
      onImageSelect(null);
    } 
    // If we still have images, select the first one
    else if (newImages.length > 0 && onImageSelect) {
      onImageSelect(newImages[0].path);
    }
    
    // Update parent component
    if (onImagesUpload) {
      onImagesUpload(newImages);
    }
  };

  return (
    <div>
      <div className="mb-4">
        <label
          htmlFor="file-upload"
          className="flex items-center justify-center w-full h-32 px-4 transition bg-white border-2 border-gray-300 border-dashed rounded-md appearance-none cursor-pointer hover:border-blue-500 focus:outline-none"
        >
          <span className="flex flex-col items-center space-y-2">
            <FaUpload className="w-6 h-6 text-blue-600" />
            <span className="font-medium text-gray-600">
              Click to upload images
            </span>
            <span className="text-xs text-gray-500">
              Supports PNG, JPG (multiple files allowed)
            </span>
          </span>
          <input
            id="file-upload"
            name="file-upload"
            type="file"
            className="hidden"
            accept="image/png, image/jpeg"
            multiple
            onChange={handleFilesChange}
          />
        </label>
      </div>

      {loading && (
        <div className="mb-4">
          <div className="w-full bg-gray-200 rounded-full h-2.5 mb-2">
            <div className="bg-blue-600 h-2.5 rounded-full" style={{ width: `${uploadProgress}%` }}></div>
          </div>
          <p className="text-center text-sm text-gray-600">Uploading {uploadProgress}%</p>
        </div>
      )}

      {error && (
        <div className="text-red-500 p-2 text-center mb-4">{error}</div>
      )}

      {success && !loading && (
        <div className="bg-green-100 text-green-800 p-2 rounded text-center mb-4">
          <FaCheck className="inline mr-1" /> Upload completed
        </div>
      )}

      {uploadedImages.length > 0 && (
        <div className="mt-4">
          <h3 className="font-medium mb-2">Uploaded Images ({uploadedImages.length})</h3>
          <div className="max-h-60 overflow-y-auto border rounded p-2">
            {uploadedImages.map((image, index) => (
              <div 
                key={index} 
                className={`flex items-center justify-between p-2 border-b last:border-b-0 cursor-pointer transition-all duration-200 ${
                  selectedImage === image.path 
                    ? 'bg-blue-100 border-blue-300 shadow-md ring-2 ring-blue-400 ring-opacity-50' 
                    : 'hover:bg-gray-50'
                }`}
                onClick={() => selectImage(image.path)}
              >
                <div className="flex items-center min-w-0 flex-1">
                  <FaImage className="text-blue-500 mr-2 flex-shrink-0" />
                  <span className="text-xs text-gray-500 mr-2 font-medium flex-shrink-0">#{index + 1}</span>
                  <span className="text-sm break-words min-w-0">{image.name}</span>
                </div>
                <button 
                  className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeImage(index);
                  }}
                  title="ลบรูปภาพ"
                >
                  <FaTrash size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default FolderBrowser;