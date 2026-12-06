import { useState } from "react";

function DashboardLayout({ datasetPanel, personaPanel, mainPanel, visualizationMode = false }) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const showSidebar = !visualizationMode || sidebarOpen;
  return <div className={visualizationMode ? `analysis-visual-workspace${sidebarOpen ? "" : " sidebar-collapsed"}` : "grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)] xl:gap-5"}>
    {visualizationMode && <button type="button" className="analysis-sidebar-toggle" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}>{sidebarOpen ? "Hide personas" : "Show personas"}</button>}
    {showSidebar && <aside aria-label="Study and persona selection" className={visualizationMode ? "analysis-visual-sidebar" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-1"}>{datasetPanel}{personaPanel}</aside>}
    <div className={visualizationMode ? "analysis-visual-main" : "min-w-0"}>{mainPanel}</div>
  </div>;
}

export default DashboardLayout;
