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
  task_number: string;
  buyer: string;
  vendor: string;
  status: 'pendiente' | 'en_proceso' | 'completado' | 'rechazado';
  assigned_to?: string;
  assigned_by?: string;
  created_at: string;
  updated_at: string;
  job_number?: string;
  rejection_number?: string;
  rejection_reason?: string;
  comments?: string;
  dificultad?: string;
  prioridad?: string;
  notes?: string;
}

interface User {
  id: string;
  username: string;
  email?: string;
  role: 'admin' | 'coordinador' | 'operador' | 'vista';
  buyers?: string[];
  created_at: string;
  is_online?: boolean;
  last_seen?: string;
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

export const CoordinatorDashboard: React.FC = () => {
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
      const creationDate = new Date(trf.created_at);
      const updateDate = new Date(trf.updated_at);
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
        { event: '*', schema: 'public', table: 'app_4c04c1770d_tasks' },
        () => {
          console.log('Real-time update detected for tasks');
          loadTRFs();
        }
      )
      .subscribe();

    const userSubscription = supabase
      .channel('users_changes')
      .on('postgres_changes', 
        { event: '*', schema: 'public', table: 'app_4c04c1770d_users' },
        () => {
          console.log('Real-time update detected for users');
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
      console.log('Loading TRFs from database...');
      const { data, error } = await supabase
        .from('app_4c04c1770d_tasks')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error loading TRFs:', error);
        throw error;
      }
      
      console.log('TRFs loaded:', data?.length || 0, 'records');
      const trfsData = data || [];
      setTrfs(trfsData);
      calculateStats(trfsData);
    } catch (error) {
      console.error('Error loading TRFs:', error);
      toast.error('Error al cargar las TRFs');
    }
  };

  const loadUsers = async () => {
    try {
      console.log('Loading users from database...');
      const { data, error } = await supabase
        .from('app_4c04c1770d_users')
        .select('*')
        .order('username');

      if (error) {
        console.error('Error loading users:', error);
        throw error;
      }
      
      console.log('Users loaded:', data?.length || 0, 'records');
      setUsers(data || []);
    } catch (error) {
      console.error('Error loading users:', error);
      toast.error('Error al cargar los usuarios');
    }
  };

  const calculateStats = (trfData: TRF[]) => {
    const total = trfData.length;
    const pendientes = trfData.filter(trf => trf.status === 'pendiente').length;
    const enProceso = trfData.filter(trf => trf.status === 'en_proceso').length;
    const completados = trfData.filter(trf => trf.status === 'completado').length;
    const rechazados = trfData.filter(trf => trf.status === 'rechazado').length;

    setStats({
      totalTRFs: total,
      pendientes,
      enProceso,
      completados,
      rechazados,
      tiempoPromedio: 0,
      satisfaccionPromedio: 0,
      eficienciaOperadores: 0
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
        .from('app_4c04c1770d_tasks')
        .update({ 
          assigned_to: operatorId,
          status: 'en_proceso',
          updated_at: new Date().toISOString()
        })
        .eq('id', trfId);

      if (error) throw error;

      toast.success(`TRF asignada a ${operator.username}`);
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
      console.log('Starting Excel download...');
      toast.info('Generando reporte Excel...');
      
      // Obtener los datos más actuales de la base de datos
      const { data: currentTRFs, error } = await supabase
        .from('app_4c04c1770d_tasks')
        .select('*')
        .order('updated_at', { ascending: false });

      if (error) {
        console.error('Database error:', error);
        throw error;
      }

      console.log('Raw data from database:', currentTRFs?.length || 0, 'records');

      if (!currentTRFs || currentTRFs.length === 0) {
        toast.warning('No hay datos disponibles para descargar');
        return;
      }

      // Filtrar datos de las últimas 48 horas
      const last48Hours = new Date();
      last48Hours.setHours(last48Hours.getHours() - 48);
      console.log('Filtering from:', last48Hours.toISOString());

      const recentTRFs = currentTRFs.filter(trf => {
        const creationDate = new Date(trf.created_at);
        const updateDate = new Date(trf.updated_at);
        const isRecent = creationDate >= last48Hours || updateDate >= last48Hours;
        return isRecent;
      });

      console.log('Filtered TRFs (last 48h):', recentTRFs.length, 'records');

      // Si no hay datos recientes, usar todos los datos
      const dataToExport = recentTRFs.length > 0 ? recentTRFs : currentTRFs;
      console.log('Data to export:', dataToExport.length, 'records');

      // Preparar datos para Excel con todos los campos relevantes
      const excelData = dataToExport.map(trf => {
        // Extract additional info from notes if available
        const notes = trf.notes || '';
        let numeroInward = '';
        let numeroSticker = '';
        let fecha = '';
        let hora = '';
        
        // Parse notes to extract additional info
        const inwardMatch = notes.match(/Inward:\s*([^|]+)/);
        const stickerMatch = notes.match(/Sticker:\s*([^|]+)/);
        const fechaMatch = notes.match(/Fecha:\s*([^|]+)/);
        
        if (inwardMatch) numeroInward = inwardMatch[1].trim();
        if (stickerMatch) numeroSticker = stickerMatch[1].trim();
        if (fechaMatch) {
          const fechaHora = fechaMatch[1].trim().split(' ');
          fecha = fechaHora[0] || '';
          hora = fechaHora[1] || '';
        }

        return {
          'Número TRF': trf.task_number || '',
          'Número Inward': numeroInward,
          'Número Sticker': numeroSticker,
          'Fecha': fecha,
          'Hora': hora,
          'Vendor': trf.vendor || '',
          'Buyer/Marca': trf.buyer || '',
          'Dificultad': trf.dificultad || '',
          'Prioridad': trf.prioridad || '',
          'Estado': trf.status || '',
          'Asignado A': trf.assigned_to || 'Sin asignar',
          'Asignado Por': trf.assigned_by || '',
          'Número JOB': trf.job_number || '',
          'Número Rechazo': trf.rejection_number || '',
          'Razón Rechazo': trf.rejection_reason || '',
          'Fecha de Creación': new Date(trf.created_at).toLocaleString('es-ES'),
          'Fecha de Actualización': new Date(trf.updated_at).toLocaleString('es-ES'),
          'Comentarios': trf.comments || '',
          'Notas': trf.notes || '',
          'Horas desde Creación': Math.round((new Date().getTime() - new Date(trf.created_at).getTime()) / (1000 * 60 * 60)),
          'Horas desde Actualización': Math.round((new Date().getTime() - new Date(trf.updated_at).getTime()) / (1000 * 60 * 60))
        };
      });

      console.log('Excel data prepared:', excelData.length, 'rows');

      // Crear hoja de estadísticas adicionales
      const statsData = [
        { 'Métrica': 'Total TRFs exportadas', 'Valor': dataToExport.length },
        { 'Métrica': 'TRFs últimas 48h', 'Valor': recentTRFs.length },
        { 'Métrica': 'Pendientes', 'Valor': dataToExport.filter(t => t.status === 'pendiente').length },
        { 'Métrica': 'En Proceso', 'Valor': dataToExport.filter(t => t.status === 'en_proceso').length },
        { 'Métrica': 'Completados', 'Valor': dataToExport.filter(t => t.status === 'completado').length },
        { 'Métrica': 'Rechazados', 'Valor': dataToExport.filter(t => t.status === 'rechazado').length },
        { 'Métrica': 'Fecha de Generación', 'Valor': new Date().toLocaleString('es-ES') }
      ];

      // Crear libro de Excel
      const wb = XLSX.utils.book_new();
      
      // Agregar hoja principal con TRFs
      const ws1 = XLSX.utils.json_to_sheet(excelData);
      XLSX.utils.book_append_sheet(wb, ws1, 'TRFs Data');
      
      // Agregar hoja de estadísticas
      const ws2 = XLSX.utils.json_to_sheet(statsData);
      XLSX.utils.book_append_sheet(wb, ws2, 'Estadísticas');

      // Generar archivo con timestamp
      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
      const filename = `TRFs_Coordinador_${timestamp}.xlsx`;
      
      console.log('Generating Excel file:', filename);
      XLSX.writeFile(wb, filename);
      
      const message = recentTRFs.length > 0 
        ? `Excel descargado: ${recentTRFs.length} TRFs de las últimas 48 horas`
        : `Excel descargado: ${dataToExport.length} TRFs (todos los registros disponibles)`;
      
      toast.success(message);
      console.log('Excel download completed successfully');
    } catch (error) {
      console.error('Error downloading Excel:', error);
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
        const trfDate = new Date(trf.created_at);
        return trfDate.toDateString() === date.toDateString();
      });
      
      last7Days.push({
        date: date.toLocaleDateString('es-ES', { month: 'short', day: 'numeric' }),
        creadas: dayTRFs.length,
        completadas: dayTRFs.filter(trf => trf.status === 'completado').length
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
            Total registros: {trfs.length} | Mostrando: {visibleTRFs.length}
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
            Descargar Excel ({trfs.length} registros)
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
            <CardTitle className="text-sm font-medium">Pendientes</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pendientes}</div>
            <p className="text-xs text-muted-foreground">
              Por asignar
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">En Proceso</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.enProceso}</div>
            <p className="text-xs text-muted-foreground">
              Siendo trabajadas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Completadas</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.completados}</div>
            <p className="text-xs text-muted-foreground">
              Finalizadas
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
                    <p className="text-gray-500">No hay TRFs disponibles</p>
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
                            <h3 className="font-semibold">TRF #{trf.task_number}</h3>
                            <Badge className={getStatusColor(trf.status)}>
                              {trf.status.replace('_', ' ')}
                            </Badge>
                            {trf.prioridad && (
                              <Badge className={getPriorityColor(trf.prioridad)}>
                                {trf.prioridad}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-gray-600">
                            {trf.buyer} {trf.vendor && `- ${trf.vendor}`}
                          </p>
                          {trf.job_number && (
                            <p className="text-sm text-green-600 font-medium">
                              JOB: {trf.job_number}
                            </p>
                          )}
                          {trf.rejection_number && (
                            <p className="text-sm text-red-600 font-medium">
                              Rechazo: {trf.rejection_number}
                            </p>
                          )}
                        </div>
                        <div className="text-right text-sm text-gray-500 space-y-1">
                          <div className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {new Date(trf.created_at).toLocaleDateString('es-ES')}
                          </div>
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {new Date(trf.updated_at).toLocaleString('es-ES')}
                          </div>
                          {trf.assigned_to && (
                            <div className="flex items-center gap-1">
                              <User className="h-3 w-3" />
                              {users.find(u => u.id === trf.assigned_to)?.username || trf.assigned_to}
                            </div>
                          )}
                        </div>
                      </div>

                      {trf.status === 'pendiente' && (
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
                                  Selecciona un operador para la TRF #{trf.task_number}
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
                                      {users.filter(user => user.role === 'operador').map((operator) => (
                                        <SelectItem key={operator.id} value={operator.id}>
                                          {operator.username}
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
                {users.filter(user => user.role === 'operador').map((operator) => {
                  const assignedTRFs = trfs.filter(trf => trf.assigned_to === operator.id);
                  const activeTRFs = assignedTRFs.filter(trf => trf.status === 'en_proceso');
                  const completedTRFs = assignedTRFs.filter(trf => trf.status === 'completado');
                  
                  return (
                    <div key={operator.id} className="border rounded-lg p-4">
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <h3 className="font-semibold">{operator.username}</h3>
                          <p className="text-sm text-gray-500">{operator.email}</p>
                          {operator.buyers && operator.buyers.length > 0 && (
                            <p className="text-sm text-gray-600">
                              Marcas: {operator.buyers.join(', ')}
                            </p>
                          )}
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
                              <span className="font-medium">TRF #{trf.task_number}</span> - {trf.buyer}
                              {trf.job_number && <span className="text-green-600 ml-2">JOB: {trf.job_number}</span>}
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