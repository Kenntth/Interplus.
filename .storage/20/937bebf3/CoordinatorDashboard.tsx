import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell } from 'recharts';
import { Calendar, Clock, User, FileText, Download, Plus, Eye, EyeOff, TrendingUp, Activity, CheckCircle, XCircle, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { supabase } from '@/lib/supabase';

interface TRF {
  id: string;
  numero_trabajo: string;
  marca: string;
  modelo: string;
  numero_serie: string;
  descripcion_problema: string;
  estado: 'pendiente' | 'en_proceso' | 'completado' | 'rechazado';
  operador_asignado?: string;
  fecha_creacion: string;
  fecha_actualizacion: string;
  observaciones?: string;
  tiempo_estimado?: number;
  prioridad: 'baja' | 'media' | 'alta';
  cliente?: string;
  telefono_cliente?: string;
  email_cliente?: string;
  fecha_limite?: string;
  costo_estimado?: number;
  costo_real?: number;
  repuestos_necesarios?: string;
  tiempo_real?: number;
  calificacion_cliente?: number;
  comentarios_cliente?: string;
  fotos?: string[];
  documentos?: string[];
  historial_estados?: Array<{
    estado: string;
    fecha: string;
    usuario: string;
    comentario?: string;
  }>;
}

interface User {
  id: string;
  email: string;
  nombre: string;
  rol: 'admin' | 'coordinador' | 'operador' | 'vista';
  activo: boolean;
  fecha_creacion: string;
  ultimo_acceso?: string;
  telefono?: string;
  especialidad?: string;
  nivel_experiencia?: string;
}

interface DashboardStats {
  totalTRFs: number;
  pendientes: number;
  enProceso: number;
  completados: number;
  rechazados: number;
  tiempoPromedio: number;
  satisfaccionPromedio: number;
  eficienciaOperadores: number;
}

const CoordinatorDashboard: React.FC = () => {
  const [trfs, setTrfs] = useState<TRF[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    totalTRFs: 0,
    pendientes: 0,
    enProceso: 0,
    completados: 0,
    rechazados: 0,
    tiempoPromedio: 0,
    satisfaccionPromedio: 0,
    eficienciaOperadores: 0
  });
  const [selectedTRF, setSelectedTRF] = useState<TRF | null>(null);
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [selectedOperator, setSelectedOperator] = useState('');
  const [showOldTRFs, setShowOldTRFs] = useState(false);
  const [loading, setLoading] = useState(true);

  // Filtrar TRFs por tiempo (últimas 48 horas por defecto)
  const filterTRFsByTime = (trfList: TRF[], hours: number = 48) => {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - hours);
    
    return trfList.filter(trf => {
      const creationDate = new Date(trf.fecha_creacion);
      const updateDate = new Date(trf.fecha_actualizacion);
      return creationDate >= cutoffTime || updateDate >= cutoffTime;
    });
  };

  const visibleTRFs = showOldTRFs ? trfs : filterTRFsByTime(trfs, 48);

  useEffect(() => {
    loadData();
    
    // Configurar actualizaciones en tiempo real
    const trfSubscription = supabase
      .channel('trfs_changes')
      .on('postgres_changes', 
        { event: '*', schema: 'public', table: 'trfs' },
        () => {
          loadTRFs();
        }
      )
      .subscribe();

    const userSubscription = supabase
      .channel('users_changes')
      .on('postgres_changes', 
        { event: '*', schema: 'public', table: 'users' },
        () => {
          loadUsers();
        }
      )
      .subscribe();

    return () => {
      trfSubscription.unsubscribe();
      userSubscription.unsubscribe();
    };
  }, []);

  const loadData = async () => {
    setLoading(true);
    await Promise.all([loadTRFs(), loadUsers()]);
    setLoading(false);
  };

  const loadTRFs = async () => {
    try {
      console.log('[DEBUG] Starting to load TRFs...');
      
      // First, let's check what tables exist
      const { data: tables, error: tablesError } = await supabase
        .from('information_schema.tables')
        .select('table_name')
        .eq('table_schema', 'public');
      
      console.log('[DEBUG] Available tables:', tables);
      
      const { data, error } = await supabase
        .from('trfs')
        .select('*')
        .order('fecha_creacion', { ascending: false });

      console.log('[DEBUG] TRFs query result:', { data, error });

      if (error) {
        console.error('[DEBUG] Error loading TRFs:', error);
        throw error;
      }
      
      const trfsData = data || [];
      console.log('[DEBUG] TRFs data loaded:', trfsData.length, 'records');
      setTrfs(trfsData);
      calculateStats(trfsData);
    } catch (error) {
      console.error('Error loading TRFs:', error);
      toast.error('Error al cargar las TRFs: ' + (error as Error).message);
    }
  };

  const loadUsers = async () => {
    try {
      console.log('[DEBUG] Starting to load users...');
      
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('activo', true)
        .order('nombre');

      console.log('[DEBUG] Users query result:', { data, error });

      if (error) {
        console.error('[DEBUG] Error loading users:', error);
        throw error;
      }
      
      console.log('[DEBUG] Users data loaded:', (data || []).length, 'records');
      setUsers(data || []);
    } catch (error) {
      console.error('Error loading users:', error);
      toast.error('Error al cargar los usuarios: ' + (error as Error).message);
    }
  };

  const calculateStats = (trfData: TRF[]) => {
    const total = trfData.length;
    const pendientes = trfData.filter(trf => trf.estado === 'pendiente').length;
    const enProceso = trfData.filter(trf => trf.estado === 'en_proceso').length;
    const completados = trfData.filter(trf => trf.estado === 'completado').length;
    const rechazados = trfData.filter(trf => trf.estado === 'rechazado').length;

    const completedTRFs = trfData.filter(trf => trf.estado === 'completado' && trf.tiempo_real);
    const tiempoPromedio = completedTRFs.length > 0 
      ? completedTRFs.reduce((sum, trf) => sum + (trf.tiempo_real || 0), 0) / completedTRFs.length 
      : 0;

    const ratedTRFs = trfData.filter(trf => trf.calificacion_cliente);
    const satisfaccionPromedio = ratedTRFs.length > 0
      ? ratedTRFs.reduce((sum, trf) => sum + (trf.calificacion_cliente || 0), 0) / ratedTRFs.length
      : 0;

    const eficienciaOperadores = completedTRFs.length > 0
      ? (completedTRFs.filter(trf => (trf.tiempo_real || 0) <= (trf.tiempo_estimado || 0)).length / completedTRFs.length) * 100
      : 0;

    setStats({
      totalTRFs: total,
      pendientes,
      enProceso,
      completados,
      rechazados,
      tiempoPromedio,
      satisfaccionPromedio,
      eficienciaOperadores
    });
  };

  const assignTRF = async (trfId: string, operatorId: string) => {
    try {
      const operator = users.find(u => u.id === operatorId);
      if (!operator) {
        toast.error('Operador no encontrado');
        return;
      }

      const { error } = await supabase
        .from('trfs')
        .update({ 
          operador_asignado: operator.nombre,
          estado: 'en_proceso',
          fecha_actualizacion: new Date().toISOString()
        })
        .eq('id', trfId);

      if (error) throw error;

      toast.success(`TRF asignada a ${operator.nombre}`);
      setIsAssignDialogOpen(false);
      setSelectedTRF(null);
      setSelectedOperator('');
      loadTRFs();
    } catch (error) {
      console.error('Error assigning TRF:', error);
      toast.error('Error al asignar la TRF');
    }
  };

  const downloadExcel = async () => {
    try {
      console.log('[DEBUG] Starting Excel download...');
      toast.info('Iniciando descarga de Excel...');

      // Obtener los datos más actuales de la base de datos
      console.log('[DEBUG] Fetching current TRFs from database...');
      const { data: currentTRFs, error } = await supabase
        .from('trfs')
        .select('*')
        .order('fecha_actualizacion', { ascending: false });

      console.log('[DEBUG] Database query result:', { 
        dataCount: currentTRFs?.length || 0, 
        error,
        sampleData: currentTRFs?.slice(0, 2) // Show first 2 records for debugging
      });

      if (error) {
        console.error('[DEBUG] Database error:', error);
        throw error;
      }

      if (!currentTRFs || currentTRFs.length === 0) {
        console.log('[DEBUG] No TRFs found in database');
        toast.warning('No se encontraron TRFs en la base de datos');
        return;
      }

      // Filtrar datos de las últimas 48 horas
      const last48Hours = new Date();
      last48Hours.setHours(last48Hours.getHours() - 48);
      console.log('[DEBUG] 48-hour cutoff time:', last48Hours.toISOString());

      const recentTRFs = currentTRFs.filter(trf => {
        const creationDate = new Date(trf.fecha_creacion);
        const updateDate = new Date(trf.fecha_actualizacion);
        const isRecent = creationDate >= last48Hours || updateDate >= last48Hours;
        
        if (!isRecent) {
          console.log('[DEBUG] Filtering out TRF:', {
            id: trf.id,
            numero_trabajo: trf.numero_trabajo,
            fecha_creacion: trf.fecha_creacion,
            fecha_actualizacion: trf.fecha_actualizacion,
            creationDate: creationDate.toISOString(),
            updateDate: updateDate.toISOString()
          });
        }
        
        return isRecent;
      });

      console.log('[DEBUG] Filtered TRFs (last 48h):', {
        totalTRFs: currentTRFs.length,
        recentTRFs: recentTRFs.length,
        filteredOut: currentTRFs.length - recentTRFs.length
      });

      if (recentTRFs.length === 0) {
        console.log('[DEBUG] No recent TRFs found after filtering');
        toast.warning('No se encontraron TRFs de las últimas 48 horas. Descargando todas las TRFs disponibles...');
        
        // If no recent TRFs, use all TRFs
        const allTRFsData = currentTRFs.map(trf => ({
          'Número de Trabajo': trf.numero_trabajo || '',
          'Marca': trf.marca || '',
          'Modelo': trf.modelo || '',
          'Número de Serie': trf.numero_serie || '',
          'Cliente': trf.cliente || '',
          'Teléfono Cliente': trf.telefono_cliente || '',
          'Email Cliente': trf.email_cliente || '',
          'Descripción del Problema': trf.descripcion_problema || '',
          'Estado': trf.estado || '',
          'Prioridad': trf.prioridad || '',
          'Operador Asignado': trf.operador_asignado || 'Sin asignar',
          'Fecha de Creación': trf.fecha_creacion ? new Date(trf.fecha_creacion).toLocaleString('es-ES') : '',
          'Fecha de Actualización': trf.fecha_actualizacion ? new Date(trf.fecha_actualizacion).toLocaleString('es-ES') : '',
          'Fecha Límite': trf.fecha_limite ? new Date(trf.fecha_limite).toLocaleString('es-ES') : '',
          'Tiempo Estimado (horas)': trf.tiempo_estimado || '',
          'Tiempo Real (horas)': trf.tiempo_real || '',
          'Costo Estimado': trf.costo_estimado || '',
          'Costo Real': trf.costo_real || '',
          'Repuestos Necesarios': trf.repuestos_necesarios || '',
          'Calificación Cliente': trf.calificacion_cliente || '',
          'Comentarios Cliente': trf.comentarios_cliente || '',
          'Observaciones': trf.observaciones || ''
        }));

        // Create Excel with all TRFs
        const wb = XLSX.utils.book_new();
        const ws1 = XLSX.utils.json_to_sheet(allTRFsData);
        XLSX.utils.book_append_sheet(wb, ws1, 'Todas las TRFs');

        const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
        const filename = `TRFs_Coordinador_Todas_${timestamp}.xlsx`;
        
        XLSX.writeFile(wb, filename);
        toast.success(`Excel descargado: ${currentTRFs.length} TRFs totales`);
        return;
      }

      // Preparar datos para Excel con todos los campos relevantes
      console.log('[DEBUG] Preparing Excel data...');
      const excelData = recentTRFs.map(trf => ({
        'Número de Trabajo': trf.numero_trabajo || '',
        'Marca': trf.marca || '',
        'Modelo': trf.modelo || '',
        'Número de Serie': trf.numero_serie || '',
        'Cliente': trf.cliente || '',
        'Teléfono Cliente': trf.telefono_cliente || '',
        'Email Cliente': trf.email_cliente || '',
        'Descripción del Problema': trf.descripcion_problema || '',
        'Estado': trf.estado || '',
        'Prioridad': trf.prioridad || '',
        'Operador Asignado': trf.operador_asignado || 'Sin asignar',
        'Fecha de Creación': trf.fecha_creacion ? new Date(trf.fecha_creacion).toLocaleString('es-ES') : '',
        'Fecha de Actualización': trf.fecha_actualizacion ? new Date(trf.fecha_actualizacion).toLocaleString('es-ES') : '',
        'Fecha Límite': trf.fecha_limite ? new Date(trf.fecha_limite).toLocaleString('es-ES') : '',
        'Tiempo Estimado (horas)': trf.tiempo_estimado || '',
        'Tiempo Real (horas)': trf.tiempo_real || '',
        'Costo Estimado': trf.costo_estimado || '',
        'Costo Real': trf.costo_real || '',
        'Repuestos Necesarios': trf.repuestos_necesarios || '',
        'Calificación Cliente': trf.calificacion_cliente || '',
        'Comentarios Cliente': trf.comentarios_cliente || '',
        'Observaciones': trf.observaciones || '',
        'Horas desde Creación': trf.fecha_creacion ? Math.round((new Date().getTime() - new Date(trf.fecha_creacion).getTime()) / (1000 * 60 * 60)) : '',
        'Horas desde Actualización': trf.fecha_actualizacion ? Math.round((new Date().getTime() - new Date(trf.fecha_actualizacion).getTime()) / (1000 * 60 * 60)) : ''
      }));

      console.log('[DEBUG] Excel data prepared:', {
        recordCount: excelData.length,
        sampleRecord: excelData[0]
      });

      // Crear hoja de estadísticas adicionales
      const statsData = [
        { 'Métrica': 'Total TRFs (últimas 48h)', 'Valor': recentTRFs.length },
        { 'Métrica': 'Pendientes', 'Valor': recentTRFs.filter(t => t.estado === 'pendiente').length },
        { 'Métrica': 'En Proceso', 'Valor': recentTRFs.filter(t => t.estado === 'en_proceso').length },
        { 'Métrica': 'Completados', 'Valor': recentTRFs.filter(t => t.estado === 'completado').length },
        { 'Métrica': 'Rechazados', 'Valor': recentTRFs.filter(t => t.estado === 'rechazado').length },
        { 'Métrica': 'Fecha de Generación', 'Valor': new Date().toLocaleString('es-ES') }
      ];

      // Crear libro de Excel
      console.log('[DEBUG] Creating Excel workbook...');
      const wb = XLSX.utils.book_new();
      
      // Agregar hoja principal con TRFs
      const ws1 = XLSX.utils.json_to_sheet(excelData);
      XLSX.utils.book_append_sheet(wb, ws1, 'TRFs Últimas 48h');
      
      // Agregar hoja de estadísticas
      const ws2 = XLSX.utils.json_to_sheet(statsData);
      XLSX.utils.book_append_sheet(wb, ws2, 'Estadísticas');

      // Generar archivo con timestamp
      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
      const filename = `TRFs_Coordinador_48h_${timestamp}.xlsx`;
      
      console.log('[DEBUG] Writing Excel file:', filename);
      XLSX.writeFile(wb, filename);
      
      console.log('[DEBUG] Excel download completed successfully');
      toast.success(`Excel descargado: ${recentTRFs.length} TRFs de las últimas 48 horas`);
    } catch (error) {
      console.error('[DEBUG] Error downloading Excel:', error);
      toast.error('Error al descargar el archivo Excel: ' + (error as Error).message);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pendiente': return 'bg-yellow-100 text-yellow-800';
      case 'en_proceso': return 'bg-blue-100 text-blue-800';
      case 'completado': return 'bg-green-100 text-green-800';
      case 'rechazado': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'alta': return 'bg-red-100 text-red-800';
      case 'media': return 'bg-yellow-100 text-yellow-800';
      case 'baja': return 'bg-green-100 text-green-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  // Datos para gráficos
  const chartData = [
    { name: 'Pendientes', value: stats.pendientes, color: '#fbbf24' },
    { name: 'En Proceso', value: stats.enProceso, color: '#3b82f6' },
    { name: 'Completados', value: stats.completados, color: '#10b981' },
    { name: 'Rechazados', value: stats.rechazados, color: '#ef4444' }
  ];

  // Datos temporales para gráfico de líneas (últimos 7 días)
  const getTemporalData = () => {
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dayTRFs = trfs.filter(trf => {
        const trfDate = new Date(trf.fecha_creacion);
        return trfDate.toDateString() === date.toDateString();
      });
      
      last7Days.push({
        date: date.toLocaleDateString('es-ES', { month: 'short', day: 'numeric' }),
        creadas: dayTRFs.length,
        completadas: dayTRFs.filter(trf => trf.estado === 'completado').length
      });
    }
    return last7Days;
  };

  const temporalData = getTemporalData();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Panel Coordinador</h1>
          <p className="text-gray-600">Gestiona y supervisa todas las TRFs del sistema</p>
          <p className="text-sm text-gray-500 mt-1">
            Debug: {trfs.length} TRFs cargadas, {visibleTRFs.length} visibles
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => setShowOldTRFs(!showOldTRFs)}
            variant="outline"
            className="flex items-center gap-2"
          >
            {showOldTRFs ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {showOldTRFs ? 'Ocultar TRFs antiguas' : 'Mostrar todas las TRFs'}
          </Button>
          <Button onClick={downloadExcel} className="flex items-center gap-2">
            <Download className="h-4 w-4" />
            Descargar Excel (48h)
          </Button>
        </div>
      </div>

      {/* Estadísticas */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total TRFs</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalTRFs}</div>
            <p className="text-xs text-muted-foreground">
              {showOldTRFs ? 'Todas las TRFs' : 'Últimas 48 horas'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Tiempo Promedio</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.tiempoPromedio.toFixed(1)}h</div>
            <p className="text-xs text-muted-foreground">
              Tiempo de resolución
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Satisfacción</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.satisfaccionPromedio.toFixed(1)}/5</div>
            <p className="text-xs text-muted-foreground">
              Calificación promedio
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Eficiencia</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.eficienciaOperadores.toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground">
              Cumplimiento de tiempos
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="trfs" className="space-y-4">
        <TabsList>
          <TabsTrigger value="trfs">TRFs</TabsTrigger>
          <TabsTrigger value="analytics">Analíticas</TabsTrigger>
          <TabsTrigger value="operators">Operadores</TabsTrigger>
        </TabsList>

        <TabsContent value="trfs" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Lista de TRFs {!showOldTRFs && '(Últimas 48 horas)'}</CardTitle>
              <CardDescription>
                {visibleTRFs.length} TRFs {!showOldTRFs && 'de las últimas 48 horas'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {visibleTRFs.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-gray-500">No hay TRFs para mostrar</p>
                    <Button onClick={loadData} className="mt-2">
                      Recargar datos
                    </Button>
                  </div>
                ) : (
                  visibleTRFs.map((trf) => (
                    <div key={trf.id} className="border rounded-lg p-4 space-y-3">
                      <div className="flex justify-between items-start">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold">{trf.numero_trabajo}</h3>
                            <Badge className={getStatusColor(trf.estado)}>
                              {trf.estado.replace('_', ' ')}
                            </Badge>
                            <Badge className={getPriorityColor(trf.prioridad)}>
                              {trf.prioridad}
                            </Badge>
                          </div>
                          <p className="text-sm text-gray-600">
                            {trf.marca} {trf.modelo} - {trf.numero_serie}
                          </p>
                          <p className="text-sm">{trf.descripcion_problema}</p>
                        </div>
                        <div className="text-right text-sm text-gray-500 space-y-1">
                          <div className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {new Date(trf.fecha_creacion).toLocaleDateString('es-ES')}
                          </div>
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {new Date(trf.fecha_actualizacion).toLocaleString('es-ES')}
                          </div>
                          {trf.operador_asignado && (
                            <div className="flex items-center gap-1">
                              <User className="h-3 w-3" />
                              {trf.operador_asignado}
                            </div>
                          )}
                        </div>
                      </div>

                      {trf.estado === 'pendiente' && (
                        <div className="flex justify-end">
                          <Dialog open={isAssignDialogOpen && selectedTRF?.id === trf.id} onOpenChange={setIsAssignDialogOpen}>
                            <DialogTrigger asChild>
                              <Button 
                                size="sm" 
                                onClick={() => setSelectedTRF(trf)}
                                className="flex items-center gap-1"
                              >
                                <Plus className="h-3 w-3" />
                                Asignar Operador
                              </Button>
                            </DialogTrigger>
                            <DialogContent>
                              <DialogHeader>
                                <DialogTitle>Asignar Operador</DialogTitle>
                                <DialogDescription>
                                  Selecciona un operador para la TRF {trf.numero_trabajo}
                                </DialogDescription>
                              </DialogHeader>
                              <div className="space-y-4">
                                <div>
                                  <Label htmlFor="operator">Operador</Label>
                                  <Select value={selectedOperator} onValueChange={setSelectedOperator}>
                                    <SelectTrigger>
                                      <SelectValue placeholder="Seleccionar operador" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {users.filter(user => user.rol === 'operador').map((operator) => (
                                        <SelectItem key={operator.id} value={operator.id}>
                                          {operator.nombre} - {operator.especialidad || 'General'}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="flex justify-end gap-2">
                                  <Button variant="outline" onClick={() => setIsAssignDialogOpen(false)}>
                                    Cancelar
                                  </Button>
                                  <Button 
                                    onClick={() => assignTRF(trf.id, selectedOperator)}
                                    disabled={!selectedOperator}
                                  >
                                    Asignar
                                  </Button>
                                </div>
                              </div>
                            </DialogContent>
                          </Dialog>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Distribución por Estado</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={chartData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, value }) => `${name}: ${value}`}
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Tendencia Temporal (7 días)</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={temporalData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="creadas" stroke="#3b82f6" name="Creadas" />
                    <Line type="monotone" dataKey="completadas" stroke="#10b981" name="Completadas" />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Estadísticas por Estado</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="value" fill="#3b82f6" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="operators" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Operadores Activos</CardTitle>
              <CardDescription>
                Lista de operadores y sus asignaciones actuales
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {users.filter(user => user.rol === 'operador').map((operator) => {
                  const assignedTRFs = trfs.filter(trf => trf.operador_asignado === operator.nombre);
                  const activeTRFs = assignedTRFs.filter(trf => trf.estado === 'en_proceso');
                  const completedTRFs = assignedTRFs.filter(trf => trf.estado === 'completado');
                  
                  return (
                    <div key={operator.id} className="border rounded-lg p-4">
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <h3 className="font-semibold">{operator.nombre}</h3>
                          <p className="text-sm text-gray-600">{operator.especialidad || 'General'}</p>
                          <p className="text-sm text-gray-500">{operator.email}</p>
                        </div>
                        <div className="text-right text-sm">
                          <div className="flex items-center gap-1 text-blue-600">
                            <Activity className="h-3 w-3" />
                            {activeTRFs.length} activas
                          </div>
                          <div className="flex items-center gap-1 text-green-600">
                            <CheckCircle className="h-3 w-3" />
                            {completedTRFs.length} completadas
                          </div>
                        </div>
                      </div>
                      
                      {activeTRFs.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-sm font-medium">TRFs Activas:</h4>
                          {activeTRFs.map((trf) => (
                            <div key={trf.id} className="text-sm bg-blue-50 p-2 rounded">
                              <span className="font-medium">{trf.numero_trabajo}</span> - {trf.descripcion_problema}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default CoordinatorDashboard;