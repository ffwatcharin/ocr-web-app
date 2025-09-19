import { FaRobot, FaCog, FaEye, FaEyeSlash, FaTrash } from 'react-icons/fa';

const CraftPanel = ({
  showCraftPanel,
  setShowCraftPanel,
  craftStatus,
  craftConfig,
  setCraftConfig,
  runCraftDetection,
  craftProcessing,
  loadCraftStatus,
  imagePath,
  referenceDetection,
  showReference,
  toggleReferenceDisplay,
  clearReferenceDetection
}) => {

  if (!showCraftPanel) return null;

  return (
    <div className="mb-4 p-4 bg-gradient-to-r from-purple-100 to-blue-100 rounded-lg border-2 border-purple-400 shadow-lg">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-semibold text-purple-800 flex items-center">
          <FaRobot className="mr-2" />
          Reference Detection
        </h3>
        <button
          onClick={() => setShowCraftPanel(false)}
          className="text-gray-500 hover:text-gray-700"
        >
          ×
        </button>
      </div>

      {/* Reference Detection Controls */}
      {referenceDetection ? (
        <div className="mb-3 p-3 bg-yellow-50 border-2 border-yellow-300 rounded-lg shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-yellow-800">
              Reference Detection Available
            </div>
            <div className="text-xs text-yellow-600">
              {referenceDetection.modelName} • {new Date(referenceDetection.timestamp).toLocaleTimeString()}
            </div>
          </div>
          <div className="text-xs text-yellow-700 mb-2">
            {referenceDetection.detections?.length || 0} detections • {referenceDetection.processingTime?.toFixed(0)}ms
          </div>
          <div className="flex space-x-2">
            <button
              onClick={toggleReferenceDisplay}
              className={`px-3 py-1 text-xs rounded flex items-center ${
                showReference 
                  ? 'bg-yellow-200 text-yellow-800 hover:bg-yellow-300' 
                  : 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200'
              }`}
            >
              {showReference ? <FaEyeSlash className="mr-1" /> : <FaEye className="mr-1" />}
              {showReference ? 'Hide Reference' : 'Show Reference'}
            </button>
            <button
              onClick={clearReferenceDetection}
              className="px-3 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200 flex items-center"
            >
              <FaTrash className="mr-1" />
              Clear Reference
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-3 p-3 bg-gray-50 border-2 border-gray-300 rounded-lg shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-gray-700">
              Reference Detection
            </div>
            <div className="text-xs text-gray-500">
              No reference available
            </div>
          </div>
          <div className="text-xs text-gray-600 mb-2">
            Use EasyOCR detection to create a reference for comparison
          </div>
          <div className="flex space-x-2">
            <button
              onClick={toggleReferenceDisplay}
              className={`px-3 py-1 text-xs rounded flex items-center ${
                showReference 
                  ? 'bg-blue-200 text-blue-800 hover:bg-blue-300' 
                  : 'bg-blue-100 text-blue-700 hover:bg-blue-200'
              }`}
            >
              {showReference ? <FaEyeSlash className="mr-1" /> : <FaEye className="mr-1" />}
              {showReference ? 'Hide Reference' : 'Show Reference'}
            </button>
            <button
              onClick={clearReferenceDetection}
              className="px-3 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200 flex items-center"
            >
              <FaTrash className="mr-1" />
              Clear Reference
            </button>
          </div>
        </div>
      )}

    </div>
  );
};

export default CraftPanel;


