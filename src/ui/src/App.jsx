import React, { useEffect } from 'react';
import SidebarRail from './components/SidebarRail.jsx';
import TopHeader from './components/TopHeader.jsx';
import WorkDesk from './components/WorkDesk.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import {
  ResumeStudioPage,
  SavedJobsPage,
  AppliedCrmPage,
  MockInterviewPage,
  RagVectorsPage,
  SettingsPage
} from './components/SecondaryPages.jsx';

function loadSequentialScripts(srcs) {
  return srcs.reduce(
    (p, src) =>
      p.then(
        () =>
          new Promise((resolve, reject) => {
            if (document.querySelector(`script[data-eh-src="${src}"]`)) {
              resolve();
              return;
            }
            const s = document.createElement('script');
            s.src = src;
            s.async = false;
            s.dataset.ehSrc = src;
            s.onload = resolve;
            s.onerror = () => reject(new Error(`Failed loading ${src}`));
            document.body.appendChild(s);
          })
      ),
    Promise.resolve()
  );
}

export default function App() {
  useEffect(() => {
    loadSequentialScripts([
      './markdownLite.js',
      './autofillEngine.js',
      './portalBridge.js',
      './app.js'
    ]).catch((err) => {
      console.error('EdgeHire legacy runtime load error:', err);
    });
  }, []);

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      <SidebarRail />

      <div className="workspace-shell flex-1 min-w-0 flex flex-col">
        <TopHeader />
        <main className="pages flex-1 min-h-0">
          <WorkDesk />
          <ResumeStudioPage />
          <SavedJobsPage />
          <AppliedCrmPage />
          <MockInterviewPage />
          <RagVectorsPage />
          <SettingsPage />
        </main>
      </div>

      <CommandPalette />
      <div className="toast" id="toast" />
    </div>
  );
}
