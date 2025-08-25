import { FaPlus, FaMousePointer, FaRobot } from 'react-icons/fa';

const ModeButtons = ({
  mode,
  setMode,
  setIsDrawing,
  setShowCrosshair,
  showCraftPanel,
  setShowCraftPanel,
  craftStatus
}) => {
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
  const shortcutText = isMac ? 'Cmd+G' : 'Ctrl+G';
  const craftShortcutText = isMac ? 'Cmd+R' : 'Ctrl+R';

  return (
    <div className="flex space-x-2 mb-4">
      <button
        onClick={() => {
          setMode('select');
          setIsDrawing(false);
          setShowCrosshair(false);
        }}
        className={`flex items-center px-3 py-1 rounded ${
          mode === 'select' ? 'bg-blue-600 text-white' : 'bg-gray-200'
        }`}
        title="Select Mode (ESC)"
      >
        <FaMousePointer className="mr-1" /> Select
      </button>
      <button
        onClick={() => {
          setMode('rect');
          setShowCrosshair(true);
        }}
        className={`flex items-center px-3 py-1 rounded ${
          mode === 'rect' ? 'bg-blue-600 text-white' : 'bg-gray-200'
        }`}
        title={`Rectangle Mode (${shortcutText})`}
      >
        <FaPlus className="mr-1" /> Rectangle
      </button>

      <button
        onClick={() => setShowCraftPanel(!showCraftPanel)}
        className={`flex items-center px-3 py-1 rounded ${
          showCraftPanel ? 'bg-purple-600 text-white' : 'bg-purple-200 text-purple-800'
        } ${!craftStatus?.model_loaded ? 'opacity-50' : ''}`}
        title={`CRAFT Detection (${craftShortcutText}) ${!craftStatus?.model_loaded ? '- No model loaded' : ''}`}
      >
        <FaRobot className="mr-1" /> CRAFT
        {craftStatus?.model_loaded && (
          <span className="ml-1 w-2 h-2 bg-green-400 rounded-full"></span>
        )}
      </button>
    </div>
  );
};

export default ModeButtons;


