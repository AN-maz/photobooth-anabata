import { Routes, Route } from "react-router-dom";
import Navbar from "./components/layout/Navbar.jsx";
import Footer from "./components/layout/Footer.jsx";
import Landing from "./pages/Landing.jsx";
import Frames from "./pages/Frames.jsx";
import Booth from "./pages/Booth.jsx";

export default function App() {
  return (
    <>
      <div className="starfield" aria-hidden="true" />
      <Navbar />
      <main className="relative z-10 flex-1">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/frames" element={<Frames />} />
          <Route path="/booth" element={<Booth />} />
        </Routes>
      </main>
      <Footer />
    </>
  );
}
