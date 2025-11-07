import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { LoginForm } from '@/components/LoginForm';
import { AdminDashboard } from '@/components/AdminDashboard';
import { CoordinatorDashboard } from '@/components/CoordinatorDashboard';
import { OperatorDashboard } from '@/components/OperatorDashboard';
import VistaDashboard from '@/components/VistaDashboard';

export default function Index() {
  const { currentUser, isAuthenticated } = useAuth();

  if (!isAuthenticated || !currentUser) {
    return <LoginForm />;
  }

  switch (currentUser.role) {
    case 'admin':
      return <AdminDashboard />;
    case 'coordinador':
      return <CoordinatorDashboard />;
    case 'operador':
      return <OperatorDashboard />;
    case 'vista':
      return <VistaDashboard />;
    default:
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-100">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-red-600 mb-4">Rol no reconocido</h1>
            <p className="text-gray-700 mb-4">
              Tu rol "{currentUser.role}" no está configurado en el sistema.
            </p>
            <p className="text-gray-600">
              Contacta al administrador para resolver este problema.
            </p>
          </div>
        </div>
      );
  }
}