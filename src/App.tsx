import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LearningProvider } from '@/context/LearningContext';
import { HomePage } from '@/pages/HomePage';
import { LessonPage } from '@/pages/LessonPage';

export const App: React.FC = () => {
  return (
    <LearningProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/lesson/:slug" element={<LessonPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </LearningProvider>
  );
};

export default App;
