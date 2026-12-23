import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Dashboard from './pages/dashboard'
import CategoryDetails from './pages/CategoryDetails'
import Login from './pages/Login'
import Comparison from './pages/Comparision'
import ExpertSummaries from './pages/ExpertSummaries'
import Contact from './pages/Contact'
import './index.css'

// Protected Route Component
const ProtectedRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  if (!token) return <Navigate to="/login" replace />;
  return children;
};

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        
        <Route path="/" element={
          <ProtectedRoute><Dashboard /></ProtectedRoute>
        } />
       
        <Route path="/category/:categoryName" element={
          <ProtectedRoute><CategoryDetails /></ProtectedRoute>
        } />

        <Route path="/comparison" element={
          <ProtectedRoute><Comparison /></ProtectedRoute>
        } />
        <Route path="/expert-summaries" element={<ProtectedRoute><ExpertSummaries /></ProtectedRoute>} />

        <Route path="/contact" element={
          <ProtectedRoute><Contact /></ProtectedRoute>
        } />
        
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
)