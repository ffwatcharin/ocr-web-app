import { FaEye, FaEyeSlash, FaTrash, FaCamera, FaArrowUp } from 'react-icons/fa';
import OverlapPanel from './OverlapPanel';

const LabelsSidebar = ({
  labels,
  activeLabel,
  setActiveLabel: setActiveLabelWithZIndex,
  labelVisibility,
  toggleLabelVisibility,
  snapBoundingBox,
  snapping,
  deleteLabel,
  updateLabelText,
  formatCoordinates,
  showAllLabels,
  hideAllLabels,
  deleteAllLabels,
  labelListRef,
  COLORS,
  craftModelInfo
}) => {
  const scrollToActiveLabel = () => {
    if (activeLabel !== null && labelListRef.current) {
      const labelElement = labelListRef.current.children[activeLabel];
      if (labelElement) {
        labelElement.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'center' 
        });
      }
    }
  };
  return (
    <div className="space-y-4">
      {/* Overlap Detection Panel */}
      <OverlapPanel
        labels={labels}
        labelVisibility={labelVisibility}
        setActiveLabel={setActiveLabelWithZIndex}
        toggleLabelVisibility={toggleLabelVisibility}
        threshold={0}
      />
      
      {/* Labels Panel */}
      <div className="bg-white p-4 rounded shadow">
        <div className="flex justify-between items-center mb-3">
          <h3 className="font-bold">Labels ({labels.length})</h3>
        <div className="flex space-x-1">
          {activeLabel !== null && (
            <button
              onClick={scrollToActiveLabel}
              className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
              title="Scroll to active label"
            >
              <FaArrowUp className="inline mr-1" /> Go to Active
            </button>
          )}
          <button
            onClick={showAllLabels}
            className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200"
            title="Show all labels"
          >
            <FaEye className="inline mr-1" /> All
          </button>
          <button
            onClick={hideAllLabels}
            className="text-xs px-2 py-1 bg-gray-100 text-gray-700 rounded hover:bg-gray-200"
            title="Hide all labels"
          >
            <FaEyeSlash className="inline mr-1" /> All
          </button>
          {labels.length > 0 && (
            <button
              onClick={deleteAllLabels}
              className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
              title="Delete all labels"
            >
              <FaTrash className="inline mr-1" /> All
            </button>
          )}
        </div>
      </div>

      {labels.length > 0 && (
        <div className="mb-3 text-xs">
          {(() => {
            const sourceCount = {};
            labels.forEach(label => {
              const source = label.source || 'unknown';
              sourceCount[source] = (sourceCount[source] || 0) + 1;
            });

            return (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1">
                  {Object.entries(sourceCount).map(([source, count]) => (
                    <span
                      key={source}
                      className={`px-2 py-1 rounded-full text-xs ${
                        source === 'craft' ? 'bg-purple-100 text-purple-800' :
                        source === 'easyocr' ? 'bg-blue-100 text-blue-800' :
                        source === 'manual' ? 'bg-green-100 text-green-800' :
                        'bg-gray-100 text-gray-800'
                      }`}
                    >
                      {count} {source.toUpperCase()}
                    </span>
                  ))}
                </div>
                
                {/* CRAFT Model Info */}
                {sourceCount.craft > 0 && craftModelInfo && (
                  <div className="p-2 bg-purple-50 border border-purple-200 rounded text-xs">
                    <div className="font-medium text-purple-800 mb-1">
                      CRAFT Model Used:
                    </div>
                    <div className="text-purple-700">
                      <div>Name: {craftModelInfo.name || 'Unknown'}</div>
                      {craftModelInfo.path && (
                        <div className="truncate" title={craftModelInfo.path}>
                          Path: {craftModelInfo.path}
                        </div>
                      )}
                      {craftModelInfo.size_mb && (
                        <div>Size: {craftModelInfo.size_mb}MB</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {labels.length === 0 ? (
        <p className="text-gray-500">No labels detected</p>
      ) : (
        <div className="space-y-2 max-h-96 overflow-y-auto" ref={labelListRef}>
          {labels.map((label, index) => {
            const isVisible = labelVisibility[index] !== false;

            let sourceColor = COLORS[index % COLORS.length];
            if (label.source === 'craft') {
              sourceColor = '#9C27B0'; // Bright Purple
            } else if (label.source === 'easyocr') {
              sourceColor = '#2196F3'; // Bright Blue
            } else if (label.source === 'manual') {
              sourceColor = '#00E676'; // Bright Green
            }

            return (
              <div 
                key={index}
                className={`p-2 border rounded transition-all ${
                  activeLabel === index ? 'border-green-500 bg-green-50' : ''
                } ${!isVisible ? 'opacity-50' : ''}`}
                onClick={() => setActiveLabelWithZIndex(index)}
              >
                <div className="flex justify-between items-center">
                  <div className="flex items-center space-x-2">
                    <div 
                      className="w-4 h-4 rounded-full border-2 border-white shadow-md"
                      style={{ 
                        backgroundColor: sourceColor,
                        boxShadow: `0 0 8px ${sourceColor}60, 0 0 16px ${sourceColor}30`
                      }}
                    ></div>
                    <span className="font-medium text-sm">
                      Label {index + 1}
                    </span>
                    {label.source && (
                      <span className={`text-xs px-1 py-0.5 rounded ${
                        label.source === 'craft' ? 'bg-purple-100 text-purple-700' :
                        label.source === 'easyocr' ? 'bg-blue-100 text-blue-700' :
                        label.source === 'manual' ? 'bg-green-100 text-green-700' :
                        'bg-gray-100 text-gray-700'
                      }`}>
                        {label.source.toUpperCase()}
                      </span>
                    )}
                    {!isVisible && (
                      <span className="text-xs text-gray-500">(Hidden)</span>
                    )}
                  </div>
                  <div className="flex space-x-1">
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleLabelVisibility(index);
                      }}
                      className={`text-sm p-1 rounded ${
                        isVisible ? 'text-green-600 hover:text-green-800' : 'text-gray-400 hover:text-gray-600'
                      }`}
                      title={isVisible ? 'Hide this label' : 'Show this label'}
                    >
                      {isVisible ? <FaEye /> : <FaEyeSlash />}
                    </button>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        snapBoundingBox(index);
                      }}
                      disabled={snapping}
                      className={`text-sm p-1 rounded ${
                        snapping ? 'text-gray-400 cursor-not-allowed' : 'text-purple-600 hover:text-purple-800'
                      }`}
                      title="Snap this bounding box"
                    >
                      <FaCamera />
                    </button>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteLabel(index);
                      }}
                      className="text-red-500 hover:text-red-700"
                    >
                      <FaTrash />
                    </button>
                  </div>
                </div>
                <input 
                  type="text"
                  value={label.text}
                  onChange={(e) => updateLabelText(index, e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full mt-1 p-1 border rounded"
                />
                <div className="mt-2 text-xs text-gray-500 break-words">
                  <details>
                    <summary>Coordinates</summary>
                    <div className="mt-1 p-1 bg-gray-100 rounded">
                      {formatCoordinates(label.coordinates)}
                    </div>
                  </details>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
};

export default LabelsSidebar;


