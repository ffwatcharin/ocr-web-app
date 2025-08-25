import { FaDownload, FaUpload } from 'react-icons/fa';

const ImageHeader = ({
  originalFilename,
  message,
  isMac,
  snapping,
  image,
  labels,
  onSnapAll,
  onExportTxt,
  onImportClick,
  importing,
  fileInputRef,
  onImportChange,
}) => {
  return (
    <div className="mb-4">
      <div className="flex justify-between items-start mb-4">
        <h2 className="text-xl font-bold">Image Labeler</h2>
        <div className="flex flex-col items-end space-y-2">
          <div className="flex items-center space-x-4">
            {message && (
              <div className={`px-3 py-1 rounded text-sm ${
                message.type === 'success' ? 'bg-green-100 text-green-800' : 
                message.type === 'warning' ? 'bg-yellow-100 text-yellow-800' :
                'bg-red-100 text-red-800'
              }`}>
                {message.text}
              </div>
            )}
            {originalFilename && (
              <div className="bg-gray-100 px-3 py-1 rounded text-sm">
                <span className="text-gray-600">File: </span>
                <span className="font-medium">{originalFilename}</span>
              </div>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <div className="bg-blue-50 px-3 py-1 rounded text-xs text-blue-700 border border-blue-200">
              <span className="font-medium">Shortcuts:</span> {isMac ? 'Cmd+G' : 'Ctrl+G'} (Rectangle) | {isMac ? 'Cmd+R' : 'Ctrl+R'} (CRAFT) | {isMac ? 'Cmd+H' : 'Ctrl+H'} (Toggle) | ESC (Select)
            </div>
            {image && labels.length > 0 && (
              <button 
                onClick={onSnapAll}
                disabled={snapping}
                className={`px-4 py-2 rounded flex items-center text-sm font-medium transition-colors ${
                  snapping 
                    ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                    : 'bg-purple-600 hover:bg-purple-700 text-white shadow-sm'
                }`}
                title="Snap all bounding boxes"
              >
                {snapping ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
                    Snapping...
                  </>
                ) : (
                  <>
                    <FaDownload className="mr-2" /> Snap All
                  </>
                )}
              </button>
            )}
            {image && (
              <>
                <button 
                  onClick={onExportTxt}
                  disabled={!image || !labels.length}
                  className={`px-4 py-2 rounded flex items-center text-sm font-medium transition-colors ${
                    !image || !labels.length 
                      ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                      : 'bg-green-600 hover:bg-green-700 text-white shadow-sm'
                  }`}
                  title="Export labels as TXT file"
                >
                  Export TXT
                </button>
                <button 
                  onClick={onImportClick}
                  disabled={!image || importing}
                  className={`px-4 py-2 rounded flex items-center text-sm font-medium transition-colors ${
                    !image || importing 
                      ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                      : 'bg-blue-500 hover:bg-blue-600 text-white shadow-sm'
                  }`}
                  title="Import labels from TXT file"
                >
                  {importing ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div>
                      Importing...
                    </>
                  ) : (
                    <>
                      <FaUpload className="mr-2" /> Import TXT
                    </>
                  )}
                </button>
                <input 
                  type="file"
                  ref={fileInputRef}
                  onChange={onImportChange}
                  accept=".txt"
                  style={{ display: 'none' }}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImageHeader;


