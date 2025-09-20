import { useState, useEffect } from 'react';
import { FaExclamationTriangle, FaEye, FaEyeSlash } from 'react-icons/fa';
import { findOverlappingLabels, getLabelsWithOverlaps } from '../utils/labeling';

const OverlapPanel = ({ 
  labels, 
  labelVisibility, 
  setActiveLabel: setActiveLabelWithZIndex, 
  toggleLabelVisibility,
  threshold = 0 
}) => {
  const [overlaps, setOverlaps] = useState([]);
  const [labelsWithOverlaps, setLabelsWithOverlaps] = useState([]);
  const [showOverlaps, setShowOverlaps] = useState(true);

  useEffect(() => {
    if (labels.length > 0) {
      const detectedOverlaps = findOverlappingLabels(labels, threshold);
      const overlappingLabels = getLabelsWithOverlaps(labels, threshold);
      
      setOverlaps(detectedOverlaps);
      setLabelsWithOverlaps(overlappingLabels);
    } else {
      setOverlaps([]);
      setLabelsWithOverlaps([]);
    }
  }, [labels, threshold]);

  const handleOverlapClick = (overlap) => {
    // Focus on the first overlapping label
    setActiveLabelWithZIndex(overlap.label1Index);
  };

  const handleLabelClick = (labelIndex) => {
    setActiveLabelWithZIndex(labelIndex);
  };

  const toggleOverlapVisibility = (labelIndex) => {
    toggleLabelVisibility(labelIndex);
  };

  if (overlaps.length === 0) {
    return (
      <div className="bg-white p-4 rounded shadow">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-green-600 flex items-center">
            <FaEye className="mr-2" />
            No Overlaps Detected
          </h3>
        </div>
        <p className="text-sm text-gray-600">
          All bounding boxes are properly separated.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white p-4 rounded shadow">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-bold text-orange-600 flex items-center">
          <FaExclamationTriangle className="mr-2" />
          Overlapping Labels ({overlaps.length})
        </h3>
        <button
          onClick={() => setShowOverlaps(!showOverlaps)}
          className="text-sm px-2 py-1 bg-gray-100 text-gray-700 rounded hover:bg-gray-200"
        >
          {showOverlaps ? <FaEyeSlash className="inline mr-1" /> : <FaEye className="inline mr-1" />}
          {showOverlaps ? 'Hide' : 'Show'}
        </button>
      </div>

      {showOverlaps && (
        <div className="space-y-3">
          {/* Overlap Summary */}
          <div className="p-3 bg-orange-50 border border-orange-200 rounded">
            <div className="text-sm font-medium text-orange-800 mb-2">
              Overlap Summary:
            </div>
            <div className="text-xs text-orange-700">
              <div>• {labelsWithOverlaps.length} labels have overlaps</div>
              <div>• {overlaps.length} overlapping pairs detected</div>
              <div>• Detection: Any pixel overlap</div>
            </div>
          </div>

          {/* Overlapping Pairs */}
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {overlaps.map((overlap, index) => (
              <div
                key={index}
                className="p-3 border border-orange-200 rounded bg-orange-50 hover:bg-orange-100 cursor-pointer transition-colors"
                onClick={() => handleOverlapClick(overlap)}
              >
                <div className="flex justify-between items-start mb-2">
                  <div className="text-sm font-medium text-orange-800">
                    Overlap #{index + 1}
                  </div>
                  <div className="text-xs text-orange-600 font-mono">
                    {overlap.overlapArea ? `${overlap.overlapArea.toFixed(0)} px²` : 'Overlapping'}
                  </div>
                </div>
                
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div 
                        className="w-3 h-3 rounded-full border border-white shadow-sm"
                        style={{ 
                          backgroundColor: overlap.label1.color || '#FF1744',
                          boxShadow: `0 0 4px ${overlap.label1.color || '#FF1744'}60`
                        }}
                      ></div>
                      <span className="text-xs font-medium">
                        Label {overlap.label1Index + 1}
                      </span>
                      <span className="text-xs text-gray-600 truncate max-w-32">
                        "{overlap.label1.text}"
                      </span>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleOverlapVisibility(overlap.label1Index);
                      }}
                      className="text-xs p-1 rounded hover:bg-orange-200"
                    >
                      {labelVisibility[overlap.label1Index] !== false ? 
                        <FaEye className="text-green-600" /> : 
                        <FaEyeSlash className="text-gray-400" />
                      }
                    </button>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div 
                        className="w-3 h-3 rounded-full border border-white shadow-sm"
                        style={{ 
                          backgroundColor: overlap.label2.color || '#00E676',
                          boxShadow: `0 0 4px ${overlap.label2.color || '#00E676'}60`
                        }}
                      ></div>
                      <span className="text-xs font-medium">
                        Label {overlap.label2Index + 1}
                      </span>
                      <span className="text-xs text-gray-600 truncate max-w-32">
                        "{overlap.label2.text}"
                      </span>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleOverlapVisibility(overlap.label2Index);
                      }}
                      className="text-xs p-1 rounded hover:bg-orange-200"
                    >
                      {labelVisibility[overlap.label2Index] !== false ? 
                        <FaEye className="text-green-600" /> : 
                        <FaEyeSlash className="text-gray-400" />
                      }
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="pt-2 border-t border-gray-200">
            <div className="text-xs text-gray-600 mb-2">Quick Actions:</div>
            <div className="flex flex-wrap gap-1">
              <button
                onClick={() => {
                  labelsWithOverlaps.forEach(index => {
                    if (labelVisibility[index] !== false) {
                      toggleLabelVisibility(index);
                    }
                  });
                }}
                className="text-xs px-2 py-1 bg-orange-100 text-orange-700 rounded hover:bg-orange-200"
              >
                Hide All Overlapping
              </button>
              <button
                onClick={() => {
                  labelsWithOverlaps.forEach(index => {
                    if (labelVisibility[index] === false) {
                      toggleLabelVisibility(index);
                    }
                  });
                }}
                className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200"
              >
                Show All Overlapping
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OverlapPanel;
