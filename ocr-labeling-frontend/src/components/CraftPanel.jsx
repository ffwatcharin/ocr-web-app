import { FaRobot, FaCog, FaList, FaCheck, FaUpload } from 'react-icons/fa';
import { useState, useEffect } from 'react';
import api from '../utils/api';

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
  onModelChange
}) => {
  const [availableModels, setAvailableModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [showModelList, setShowModelList] = useState(false);
  const [selectedModel, setSelectedModel] = useState(null);

  // Load available models when component mounts
  useEffect(() => {
    if (showCraftPanel) {
      loadAvailableModels();
    }
  }, [showCraftPanel]);

  // Load available models from backend
  const loadAvailableModels = async () => {
    try {
      setLoadingModels(true);
      const response = await api.get('/craft/models');
      if (response.data.success) {
        setAvailableModels(response.data.models || []);
        // Set current loaded model as selected
        if (craftStatus?.model_path) {
          const currentModel = response.data.models.find(m => m.path === craftStatus.model_path);
          if (currentModel) {
            setSelectedModel(currentModel);
          }
        }
      }
    } catch (error) {
      console.error('Error loading models:', error);
      setAvailableModels([]);
    } finally {
      setLoadingModels(false);
    }
  };

  // Handle model selection
  const handleModelSelect = async (model) => {
    try {
      setLoadingModels(true);
      const response = await api.post('/craft/load-model', {
        model_path: model.path
      });
      
      if (response.data.success) {
        setSelectedModel(model);
        if (onModelChange) {
          onModelChange(model);
        }
        // Refresh CRAFT status
        await loadCraftStatus();
      }
    } catch (error) {
      console.error('Error loading model:', error);
    } finally {
      setLoadingModels(false);
    }
  };

  if (!showCraftPanel) return null;

  return (
    <div className="mb-4 p-4 bg-gradient-to-r from-purple-100 to-blue-100 rounded-lg border-2 border-purple-400 shadow-lg">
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
      <div className="mb-3 p-3 bg-white rounded-lg border-2 border-gray-300 shadow-md">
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

        {craftStatus?.model_loaded && (
          <div className="mt-2 p-2 bg-green-100 border-2 border-green-400 rounded shadow-sm">
            <div className="text-xs text-green-800">
              <strong>Active Model:</strong> {craftStatus.model_name || 'Unknown'}
            </div>
            {craftStatus.model_path && (
              <div className="text-xs text-green-600 truncate" title={craftStatus.model_path}>
                Path: {craftStatus.model_path}
              </div>
            )}
            {craftStatus.model_info && Object.keys(craftStatus.model_info).length > 0 && (
              <div className="text-xs text-green-600">
                Architecture: {craftStatus.model_info.model_architecture || 'CRAFT'} 
                {craftStatus.model_info.epoch && ` (Epoch: ${craftStatus.model_info.epoch})`}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Model Selection */}
      <div className="mb-3">
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-sm font-medium text-gray-700">Select Model</h4>
          <button
            onClick={() => setShowModelList(!showModelList)}
            className="flex items-center text-sm text-purple-600 hover:text-purple-800"
          >
            <FaList className="mr-1" />
            {showModelList ? 'Hide' : 'Show'} Models
          </button>
        </div>

        {showModelList && (
          <div className="bg-white rounded-lg border max-h-48 overflow-y-auto">
            {loadingModels ? (
              <div className="p-3 text-center text-sm text-gray-500">
                <div className="animate-spin rounded-full h-4 w-4 border-2 border-purple-500 border-t-transparent mx-auto mb-2"></div>
                Loading models...
              </div>
            ) : availableModels.length > 0 ? (
              <div className="divide-y">
                {availableModels.map((model, index) => (
                  <div
                    key={index}
                    className={`p-3 cursor-pointer hover:bg-purple-50 transition-colors ${
                      selectedModel?.path === model.path ? 'bg-purple-100 border-l-4 border-purple-500' : ''
                    }`}
                    onClick={() => handleModelSelect(model)}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-gray-900 truncate">
                          {model.custom_name || model.name}
                        </div>
                        <div className="text-xs text-gray-500 truncate">
                          {model.original_name}
                        </div>
                        <div className="text-xs text-gray-400">
                          {model.size_mb ? `${model.size_mb}MB` : 'Unknown size'}
                        </div>
                      </div>
                      {selectedModel?.path === model.path && (
                        <FaCheck className="text-purple-600 ml-2" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3 text-center text-sm text-gray-500">
                No models available
              </div>
            )}
          </div>
        )}

        {selectedModel && (
          <div className="mt-2 p-2 bg-purple-50 border border-purple-200 rounded text-sm">
            <div className="font-medium text-purple-800">
              Current: {selectedModel.custom_name || selectedModel.name}
            </div>
            <div className="text-xs text-purple-600">
              {selectedModel.original_name} • {selectedModel.size_mb ? `${selectedModel.size_mb}MB` : 'Unknown size'}
            </div>
          </div>
        )}
      </div>

      // ในไฟล์: ocr-labeling-frontend/src/components/CraftPanel.jsx
// ค้นหา section "CRAFT Configuration" และแทนที่ด้วย:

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
            step="0.05"
            value={craftConfig.textThreshold}
            onChange={(e) => setCraftConfig(prev => ({
              ...prev,
              textThreshold: parseFloat(e.target.value)
            }))}
            className="w-full px-2 py-1 text-sm border rounded focus:ring-1 focus:ring-purple-500"
          />
        </div>
        
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Link Threshold
          </label>
          <input
            type="number"
            min="0"
            max="1"
            step="0.05"
            value={craftConfig.linkThreshold}
            onChange={(e) => setCraftConfig(prev => ({
              ...prev,
              linkThreshold: parseFloat(e.target.value)
            }))}
            className="w-full px-2 py-1 text-sm border rounded focus:ring-1 focus:ring-purple-500"
          />
        </div>
        
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Low Text
          </label>
          <input
            type="number"
            min="0"
            max="1"
            step="0.05"
            value={craftConfig.lowText}
            onChange={(e) => setCraftConfig(prev => ({
              ...prev,
              lowText: parseFloat(e.target.value)
            }))}
            className="w-full px-2 py-1 text-sm border rounded focus:ring-1 focus:ring-purple-500"
          />
        </div>
        
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Canvas Size
          </label>
          <select
            value={craftConfig.canvasSize}
            onChange={(e) => setCraftConfig(prev => ({
              ...prev,
              canvasSize: parseInt(e.target.value)
            }))}
            className="w-full px-2 py-1 text-sm border rounded focus:ring-1 focus:ring-purple-500"
          >
            <option value={640}>640 (Fast)</option>
            <option value={1280}>1280 (Balanced)</option>
            <option value={1920}>1920 (High Quality)</option>
            <option value={2240}>2240 (Training Default)</option>
            <option value={2560}>2560 (Ultra High)</option>
          </select>
        </div>
        
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Mag Ratio
          </label>
          <input
            type="number"
            min="1.0"
            max="3.0"
            step="0.1"
            value={craftConfig.magRatio}
            onChange={(e) => setCraftConfig(prev => ({
              ...prev,
              magRatio: parseFloat(e.target.value)
            }))}
            className="w-full px-2 py-1 text-sm border rounded focus:ring-1 focus:ring-purple-500"
          />
        </div>
      </div>
      
      {/* Quick presets */}
      <div className="mb-3 border-t pt-3">
        <div className="text-xs font-medium text-gray-700 mb-2">Quick Presets:</div>
        <div className="flex space-x-2 flex-wrap">
          <button
            onClick={() => setCraftConfig(prev => ({
              ...prev,
              textThreshold: 0.75,
              linkThreshold: 0.2,
              lowText: 0.5,
              canvasSize: 2240,
              magRatio: 1.75
            }))}
            className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 mb-1"
          >
            Training Config
          </button>
          <button
            onClick={() => setCraftConfig(prev => ({
              ...prev,
              textThreshold: 0.5,
              linkThreshold: 0.15,
              lowText: 0.3,
              canvasSize: 1280,
              magRatio: 1.5
            }))}
            className="px-2 py-1 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200 mb-1"
          >
            Medium Sensitivity
          </button>
          <button
            onClick={() => setCraftConfig(prev => ({
              ...prev,
              textThreshold: 0.3,
              linkThreshold: 0.1,
              lowText: 0.2,
              canvasSize: 1280,
              magRatio: 1.5
            }))}
            className="px-2 py-1 text-xs bg-yellow-100 text-yellow-700 rounded hover:bg-yellow-200 mb-1"
          >
            High Sensitivity
          </button>
          <button
            onClick={() => setCraftConfig(prev => ({
              ...prev,
              textThreshold: 0.1,
              linkThreshold: 0.05,
              lowText: 0.1,
              canvasSize: 1280,
              magRatio: 1.5
            }))}
            className="px-2 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200 mb-1"
          >
            Very Sensitive
          </button>
        </div>
        <div className="text-xs text-gray-500 mt-2">
          <strong>Training Config:</strong> Uses exact parameters from model training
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
        
        <button
          onClick={async () => {
            try {
              const response = await api.get('/craft/current-model');
              if (response.data.success) {
                console.log('Current model info:', response.data);
                alert(`Current Model: ${response.data.model_info.name}\nPath: ${response.data.model_info.path}\nSize: ${response.data.model_info.size_mb}MB`);
              } else {
                alert('No model currently loaded');
              }
            } catch (error) {
              console.error('Error getting current model:', error);
              alert('Error getting current model info');
            }
          }}
          className="px-3 py-2 bg-blue-200 hover:bg-blue-300 rounded flex items-center"
          title="Check current model"
        >
          🔍
        </button>
      </div>

      {!craftStatus?.model_loaded && (
        <div className="mt-3 p-2 bg-yellow-100 border border-yellow-300 rounded text-sm text-yellow-800">
          <div className="flex items-center justify-between">
            <div>
              <strong>No CRAFT model loaded.</strong> Go to the CRAFT Tester page to upload your trained model.
            </div>
            <a
              href="/craft"
              className="px-3 py-1 bg-yellow-600 hover:bg-yellow-700 text-white text-xs rounded flex items-center"
            >
              <FaUpload className="mr-1" />
              Upload Model
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export default CraftPanel;


