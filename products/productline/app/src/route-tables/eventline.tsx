import { Routes, Route } from "react-router-dom";
import Eventline from "@/pages/Eventline";
import ProductlineNotFound from "@/pages/ProductlineNotFound";

/** The routes of eventline's app; vite.config.ts points @/route-table here in its build (spec 099). */
export const RouteTable = () => (
  <Routes>
    <Route path="/" element={<Eventline />} />
    {/* Today's app answers there too, so old bookmarks may hold it (FR-015). */}
    <Route path="/index.html" element={<Eventline />} />
    <Route path="*" element={<ProductlineNotFound />} />
  </Routes>
);
