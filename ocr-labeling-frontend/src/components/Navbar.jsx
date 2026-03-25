import { Link } from 'react-router-dom';

const Navbar = () => {
  return (
    <nav className="bg-blue-600 text-white shadow-lg">
      <div className="container mx-auto px-4">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center">
            <span className="text-xl font-bold">OCR Labeling Tool</span>
          </div>
          <div className="flex">
            <Link
              to="/label"
              className="px-4 py-2 rounded hover:bg-blue-700 transition-colors"
            >
              Label OCR
            </Link>
            <Link
              to="/run"
              className="px-4 py-2 rounded hover:bg-blue-700 transition-colors"
            >
              OCR Run
            </Link>
            <Link
              to="/compare"
              className="px-4 py-2 rounded hover:bg-blue-700 transition-colors"
            >
              Model Comparison
            </Link>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;