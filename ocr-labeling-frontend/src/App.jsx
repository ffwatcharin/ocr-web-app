import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import LabelOCR from './pages/LabelOCR';
import OCRRun from './pages/OCRRun';
import CraftTester from './pages/CraftTester'; // ← ตรวจสอบบรรทัดนี้

function App() {
  return (
    <Router>
      <div className="min-h-screen bg-gray-100">
        <Navbar />
        <div className="container mx-auto px-4 py-8">
          <Routes>
            <Route path="/" element={<LabelOCR />} />
            <Route path="/label" element={<LabelOCR />} />
            <Route path="/run" element={<OCRRun />} />
            <Route path="/craft" element={<CraftTester />} /> {/* ← ตรวจสอบบรรทัดนี้ */}
          </Routes>
        </div>
      </div>
    </Router>
  );
}

export default App;