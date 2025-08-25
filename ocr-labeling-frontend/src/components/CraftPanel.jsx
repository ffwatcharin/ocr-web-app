import { FaRobot, FaCog } from 'react-icons/fa';

const CraftPanel = ({
  showCraftPanel,
  setShowCraftPanel,
  craftStatus,
  craftConfig,
  setCraftConfig,
  runCraftDetection,
  craftProcessing,
  loadCraftStatus,
  imagePath
}) => {
  if (!showCraftPanel) return null;

  return (
    <div className="mb-4 p-4 bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg border border-purple-200">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-semibold text-purple-800 flex items-center">
          <FaRobot className="mr-2" />
          CRAFT Text Detection
        </h3>
        <button
          onClick={() => setShowCraftPanel(false)}
          className="text-gray-500 hover:text-gray-700"
        >
          ×
        </button>
      </div>

      {/* CRAFT Status */}
      <div className="mb-3 p-3 bg-white rounded-lg border">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-sm font-medium">Status: </span>
            <span className={`px-2 py-1 rounded-full text-xs ${
              craftStatus?.model_loaded 
                ? 'bg-green-100 text-green-800' 
                : 'bg-red-100 text-red-800'
            }`}>
              {craftStatus?.model_loaded ? 'Model Loaded' : 'No Model'}
            </span>
          </div>
          <div className="text-sm text-gray-600">
            Device: {craftStatus?.device_info?.device_type?.toUpperCase() || 'Unknown'}
          </div>
        </div>

        {craftStatus?.model_info && Object.keys(craftStatus.model_info).length > 0 && (
          <div className="mt-2 text-xs text-gray-600">
            Model: {craftStatus.model_info.model_architecture || 'CRAFT'} 
            {craftStatus.model_info.epoch && ` (Epoch: ${craftStatus.model_info.epoch})`}
          </div>
        )}
      </div>

      {/* CRAFT Configuration */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Text Threshold
          </label>
          <input
            type="number"
            min="0"
            max="1"
            step="0.1"
            value={craftConfig.textThreshold}
            onChange={(e) => setCraftConfig(prev => ({
              ...prev,
              textThreshold: parseFloat(e.target.value)
            }))}
            className="w-full px-2 py-1 text-sm border rounded focus:ring-1 focus:ring-purple-500"
          />
        </div>
      </div>

      {/* CRAFT Actions */}
      <div className="flex space-x-2">
        <button
          onClick={runCraftDetection}
          disabled={!imagePath || craftProcessing || !craftStatus?.model_loaded}
          className={`flex-1 px-4 py-2 rounded flex items-center justify-center ${
            !imagePath || craftProcessing || !craftStatus?.model_loaded
              ? 'bg-gray-300 cursor-not-allowed'
              : 'bg-purple-600 hover:bg-purple-700 text-white'
          }`}
        >
          {craftProcessing ? (
            <>
              <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
              Processing...
            </>
          ) : (
            <>
              <FaRobot className="mr-2" />
              Run CRAFT Detection
            </>
          )}
        </button>

        <button
          onClick={loadCraftStatus}
          className="px-3 py-2 bg-gray-200 hover:bg-gray-300 rounded flex items-center"
          title="Refresh CRAFT status"
        >
          <FaCog className="text-gray-600" />
        </button>
      </div>

      {!craftStatus?.model_loaded && (
        <div className="mt-3 p-2 bg-yellow-100 border border-yellow-300 rounded text-sm text-yellow-800">
          <strong>No CRAFT model loaded.</strong> Go to the CRAFT Tester page to upload your trained model.
        </div>
      )}
    </div>
  );
};

export default CraftPanel;


