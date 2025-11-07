import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { User, Task } from "@/types";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications } from "@/contexts/NotificationContext";
import { useUserStatus } from "@/hooks/useUserStatus";
import { useTaskCleanup } from "@/hooks/useTaskCleanup";
import { TaskCard } from "./TaskCard";
import { CoordinatorAnalyticsDashboard } from "./CoordinatorAnalyticsDashboard";
import { ExcelUploader } from "./ExcelUploader";
import { exportTRFsToExcel, getExportSummary } from "@/utils/excelExport";
import { BarChart3, LogOut, CheckSquare, Bell, TrendingUp, Users, Circle, Clock, CheckCircle, XCircle, RefreshCw, Wifi, WifiOff, Download, Filter, Target, Award, Timer, Calendar } from 'lucide-react';
import { Bar, BarChart, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell, Area, AreaChart } from 'recharts';
import { supabase } from '@/lib/supabase';

export const CoordinatorDashboard: React.FC = () => {
  const { logout, currentUser } = useAuth();
  const { notifications, getUnreadCount, markAsRead, addNotification } = useNotifications();
  const { onlineUsers } = useUserStatus(currentUser?.id || null);
  const [users, setUsers] = useState<User[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [operators, setOperators] = useState<User[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [isConnected, setIsConnected] = useState(true);
  const [exportLoading, setExportLoading] = useState(false);
  
  // Filter states for tasks
  const [taskFilter, setTaskFilter] = useState<'all' | 'completed' | 'rejected'>('all');

  // Use task cleanup hook
  useTaskCleanup();

  useEffect(() => {
    loadData();
    
    // Set up real-time subscriptions with connection monitoring
    const tasksChannel = supabase
      .channel('coordinator-tasks-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_4c04c1770d_tasks'
        },
        (payload) => {
          console.log('[COORDINATOR] Real-time task change detected:', payload);
          setIsConnected(true);
          setLastUpdated(new Date());
          loadTasks();
        }
      )
      .subscribe((status) => {
        console.log('[COORDINATOR] Tasks subscription status:', status);
        setIsConnected(status === 'SUBSCRIBED');
      });

    const usersChannel = supabase
      .channel('coordinator-users-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_4c04c1770d_users'
        },
        (payload) => {
          console.log('[COORDINATOR] Real-time user change detected:', payload);
          setIsConnected(true);
          setLastUpdated(new Date());
          loadUsers();
        }
      )
      .subscribe((status) => {
        console.log('[COORDINATOR] Users subscription status:', status);
        setIsConnected(status === 'SUBSCRIBED');
      });

    // Connection monitoring
    const checkConnection = setInterval(() => {
      if (supabase.realtime.isConnected()) {
        setIsConnected(true);
      } else {
        setIsConnected(false);
        console.warn('[COORDINATOR] Real-time connection lost');
      }
    }, 10000); // Check every 10 seconds

    return () => {
      supabase.removeChannel(tasksChannel);
      supabase.removeChannel(usersChannel);
      clearInterval(checkConnection);
    };
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      await Promise.all([loadUsers(), loadTasks()]);
      setLastUpdated(new Date());
      setMessage('✅ Dashboard actualizado correctamente');
      setTimeout(() => setMessage(''), 3000);
    } catch (error) {
      console.error('[COORDINATOR] Error loading data:', error);
      setMessage('❌ Error al actualizar el dashboard');
      setTimeout(() => setMessage(''), 5000);
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async () => {
    try {
      const { data, error } = await supabase
        .from('app_4c04c1770d_users')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('[COORDINATOR] Error loading users:', error);
        throw error;
      }

      if (data) {
        const formattedUsers: User[] = data.map(user => ({
          id: user.id,
          username: user.username,
          password: user.password,
          role: user.role,
          buyers: user.buyers || [],
          createdAt: user.created_at,
          isOnline: user.is_online || false,
          lastSeen: user.last_seen
        }));

        setUsers(formattedUsers);
        setOperators(formattedUsers.filter(u => u.role === 'operador'));
        console.log(`[COORDINATOR] Loaded ${formattedUsers.length} users, ${formattedUsers.filter(u => u.role === 'operador').length} operators`);
      }
    } catch (error) {
      console.error('[COORDINATOR] Error in loadUsers:', error);
      throw error;
    }
  };

  const loadTasks = async () => {
    try {
      // Enhanced: Get current data with 48-hour filter for Excel export
      const fortyEightHoursAgo = new Date();
      fortyEightHoursAgo.setHours(fortyEightHoursAgo.getHours() - 48);

      // For dashboard view: Filter out completed/rejected tasks older than 24 hours
      const twentyFourHoursAgo = new Date();
      twentyFourHoursAgo.setHours(twentyFourHoursAgo.getHours() - 24);

      const { data, error } = await supabase
        .from('app_4c04c1770d_tasks')
        .select('*')
        .or(`status.eq.pendiente,status.eq.en_proceso,and(status.in.(completado,rechazado),updated_at.gte.${twentyFourHoursAgo.toISOString()})`)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('[COORDINATOR] Error loading tasks:', error);
        throw error;
      }

      if (data) {
        const formattedTasks: Task[] = data.map(task => {
          // Extract sticker, fecha, and hora from notes if they exist
          const notes = task.notes || '';
          let sticker = '';
          let fecha = '';
          let hora = '';
          
          // Parse notes to extract sticker and date info
          const stickerMatch = notes.match(/Sticker:\s*([^|]+)/);
          const fechaMatch = notes.match(/Fecha:\s*([^|]+)/);
          
          if (stickerMatch) sticker = stickerMatch[1].trim();
          if (fechaMatch) {
            const fechaHora = fechaMatch[1].trim().split(' ');
            fecha = fechaHora[0] || '';
            hora = fechaHora[1] || '';
          }

          return {
            id: task.id,
            numeroTRF: task.task_number,
            numeroInward: task.numero_inward || '',
            numeroSticker: sticker,
            fecha: fecha,
            hora: hora,
            vendor: task.vendor || '',
            buyer: task.buyer,
            dificultad: task.dificultad || 'medio',
            prioridad: task.prioridad || 'media',
            assignedTo: task.assigned_to,
            assignedBy: task.assigned_by,
            status: task.status,
            jobNumber: task.job_number,
            rejectionNumber: task.rejection_number,
            rejectionReason: task.rejection_reason,
            createdAt: task.created_at,
            updatedAt: task.updated_at,
            comments: task.comments
          };
        });

        setTasks(formattedTasks);
        console.log(`[COORDINATOR] Loaded ${formattedTasks.length} tasks (filtered by 24h rule for completed/rejected)`);
      }
    } catch (error) {
      console.error('[COORDINATOR] Error in loadTasks:', error);
      throw error;
    }
  };

  const handleExportExcel = async () => {
    try {
      setExportLoading(true);
      setMessage('📊 Generando reporte Excel con datos de las últimas 48 horas...');

      // Get fresh data from database with 48-hour filter
      const fortyEightHoursAgo = new Date();
      fortyEightHoursAgo.setHours(fortyEightHoursAgo.getHours() - 48);

      const { data: currentTRFs, error } = await supabase
        .from('app_4c04c1770d_tasks')
        .select('*')
        .or(`created_at.gte.${fortyEightHoursAgo.toISOString()},updated_at.gte.${fortyEightHoursAgo.toISOString()}`)
        .order('updated_at', { ascending: false });

      if (error) throw error;

      // Format the fresh data for export
      const recentTasks: Task[] = (currentTRFs || []).map(task => {
        const notes = task.notes || '';
        let sticker = '';
        let fecha = '';
        let hora = '';
        
        const stickerMatch = notes.match(/Sticker:\s*([^|]+)/);
        const fechaMatch = notes.match(/Fecha:\s*([^|]+)/);
        
        if (stickerMatch) sticker = stickerMatch[1].trim();
        if (fechaMatch) {
          const fechaHora = fechaMatch[1].trim().split(' ');
          fecha = fechaHora[0] || '';
          hora = fechaHora[1] || '';
        }

        return {
          id: task.id,
          numeroTRF: task.task_number,
          numeroInward: task.numero_inward || '',
          numeroSticker: sticker,
          fecha: fecha,
          hora: hora,
          vendor: task.vendor || '',
          buyer: task.buyer,
          dificultad: task.dificultad || 'medio',
          prioridad: task.prioridad || 'media',
          assignedTo: task.assigned_to,
          assignedBy: task.assigned_by,
          status: task.status,
          jobNumber: task.job_number,
          rejectionNumber: task.rejection_number,
          rejectionReason: task.rejection_reason,
          createdAt: task.created_at,
          updatedAt: task.updated_at,
          comments: task.comments
        };
      });

      const exportResult = exportTRFsToExcel(recentTasks, users);
      const summary = getExportSummary(recentTasks);

      setMessage(`✅ Reporte Excel generado: ${exportResult.fileName}
📋 Resumen de las últimas 48 horas:
• Total TRFs: ${summary.total}
• En Proceso: ${summary.enProceso}  
• Completados: ${summary.completados} (${summary.conJOB} con JOB)
• Rechazados: ${summary.rechazados} (${summary.conRechazo} con número rechazo)
• Datos actualizados hasta: ${new Date().toLocaleString('es-ES')}`);

      setTimeout(() => setMessage(''), 10000);
    } catch (error) {
      console.error('Error exporting Excel:', error);
      setMessage('❌ Error al generar el reporte Excel');
      setTimeout(() => setMessage(''), 5000);
    } finally {
      setExportLoading(false);
    }
  };

  const handleTasksImported = (importedTasks: Task[]) => {
    setTasks(prev => [...importedTasks, ...prev]);
    setMessage(`✅ ${importedTasks.length} TRFs importados y asignados automáticamente`);
    setLastUpdated(new Date());
    
    // Send notifications to assigned operators
    importedTasks.forEach(task => {
      const assignedOperator = operators.find(op => op.id === task.assignedTo);
      if (assignedOperator) {
        addNotification({
          message: `Se te ha asignado un nuevo TRF #${task.numeroTRF} para la marca ${task.buyer}`,
          type: 'task_assigned',
          userId: task.assignedTo,
          taskId: task.id,
          read: false
        });
      }
    });

    setTimeout(() => setMessage(''), 5000);
  };

  // Get comprehensive operator performance data
  const getOperatorPerformanceData = () => {
    return operators.map(operator => {
      const operatorTasks = tasks.filter(task => task.assignedTo === operator.id);
      const completedTasks = operatorTasks.filter(task => task.status === 'completado');
      const rejectedTasks = operatorTasks.filter(task => task.status === 'rechazado');
      const pendingTasks = operatorTasks.filter(task => task.status === 'pendiente');
      const inProgressTasks = operatorTasks.filter(task => task.status === 'en_proceso');
      
      // Calculate success rate
      const totalFinished = completedTasks.length + rejectedTasks.length;
      const successRate = totalFinished > 0 ? (completedTasks.length / totalFinished) * 100 : 0;
      
      // Calculate average completion time (simplified - using creation to update time)
      const avgCompletionTime = completedTasks.length > 0 
        ? completedTasks.reduce((acc, task) => {
            const created = new Date(task.createdAt);
            const updated = new Date(task.updatedAt || task.createdAt);
            return acc + (updated.getTime() - created.getTime());
          }, 0) / completedTasks.length / (1000 * 60 * 60) // Convert to hours
        : 0;

      return {
        id: operator.id,
        name: operator.username,
        totalTasks: operatorTasks.length,
        completedTasks: completedTasks.length,
        rejectedTasks: rejectedTasks.length,
        pendingTasks: pendingTasks.length,
        inProgressTasks: inProgressTasks.length,
        successRate: Math.round(successRate),
        avgCompletionTime: Math.round(avgCompletionTime * 10) / 10, // Round to 1 decimal
        isOnline: onlineUsers.includes(operator.id),
        buyers: operator.buyers || []
      };
    });
  };

  // NEW: Get detailed operator assignment data with ALL TRFs
  const getDetailedOperatorAssignments = () => {
    return operators.map(operator => {
      const operatorTasks = tasks.filter(task => task.assignedTo === operator.id);
      
      return {
        operatorId: operator.id,
        operatorName: operator.username,
        totalAsignadas: operatorTasks.length,
        allTasks: operatorTasks.map(task => ({
          id: task.id,
          numeroTRF: task.numeroTRF,
          buyer: task.buyer,
          vendor: task.vendor,
          dificultad: task.dificultad,
          prioridad: task.prioridad,
          status: task.status,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
          jobNumber: task.jobNumber,
          rejectionNumber: task.rejectionNumber
        })),
        isOnline: onlineUsers.includes(operator.id),
        buyers: operator.buyers || []
      };
    });
  };

  // NEW: Get temporal data for TRF trends by operator
  const getTemporalTRFData = () => {
    // Group tasks by week for the last 8 weeks
    const weeks = [];
    const now = new Date();
    
    for (let i = 7; i >= 0; i--) {
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - (i * 7));
      weekStart.setHours(0, 0, 0, 0);
      
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);
      weekEnd.setHours(23, 59, 59, 999);
      
      const weekLabel = `Sem ${weekStart.getDate()}/${weekStart.getMonth() + 1}`;
      
      const weekData: Record<string, any> = {
        week: weekLabel,
        weekStart: weekStart.toISOString(),
        weekEnd: weekEnd.toISOString()
      };
      
      // Add data for each operator
      operators.forEach(operator => {
        const operatorTasks = tasks.filter(task => 
          task.assignedTo === operator.id &&
          new Date(task.createdAt) >= weekStart &&
          new Date(task.createdAt) <= weekEnd
        );
        
        const completedTasks = operatorTasks.filter(task => task.status === 'completado');
        const rejectedTasks = operatorTasks.filter(task => task.status === 'rechazado');
        
        weekData[`${operator.username}_total`] = operatorTasks.length;
        weekData[`${operator.username}_completadas`] = completedTasks.length;
        weekData[`${operator.username}_rechazadas`] = rejectedTasks.length;
      });
      
      weeks.push(weekData);
    }
    
    return weeks;
  };

  // Get operator assignment data for the main chart
  const getOperatorChartData = () => {
    const operatorPerformance = getOperatorPerformanceData();
    
    return operatorPerformance.map(op => ({
      operatorName: op.name,
      totalAsignadas: op.totalTasks,
      completadas: op.completedTasks,
      rechazadas: op.rejectedTasks,
      isOnline: op.isOnline
    }));
  };

  const getMyNotifications = () => {
    return notifications.filter(n => n.userId === currentUser?.id);
  };

  const getTaskStats = () => {
    const inProgressTasks = tasks.filter(task => task.status === 'en_proceso');
    const completedTasks = tasks.filter(task => task.status === 'completado');
    const rejectedTasks = tasks.filter(task => task.status === 'rechazado');
    
    return {
      inProgress: inProgressTasks.length,
      completed: completedTasks.length,
      rejected: rejectedTasks.length,
      total: tasks.length
    };
  };

  // Filter tasks based on selected filter
  const getFilteredTasks = () => {
    switch (taskFilter) {
      case 'completed':
        return tasks.filter(task => task.status === 'completado');
      case 'rejected':
        return tasks.filter(task => task.status === 'rechazado');
      default:
        return tasks;
    }
  };

  const operatorPerformanceData = getOperatorPerformanceData();
  const detailedOperatorAssignments = getDetailedOperatorAssignments();
  const temporalTRFData = getTemporalTRFData();
  const operatorChartData = getOperatorChartData();
  const myNotifications = getMyNotifications();
  const unreadCount = getUnreadCount(currentUser?.id || '');
  const onlineOperators = operators.filter(op => onlineUsers.includes(op.id));
  const taskStats = getTaskStats();
  const todayTasksCount = tasks.filter(task => 
    new Date(task.createdAt).toDateString() === new Date().toDateString()
  ).length;
  const filteredTasks = getFilteredTasks();

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgente': return 'bg-red-500 text-white';
      case 'alta': return 'bg-red-100 text-red-800';
      case 'media': return 'bg-yellow-100 text-yellow-800';
      case 'baja': return 'bg-green-100 text-green-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getDifficultyColor = (difficulty: string) => {
    switch (difficulty) {
      case 'dificil': return 'bg-red-100 text-red-800';
      case 'medio': return 'bg-yellow-100 text-yellow-800';
      case 'facil': return 'bg-green-100 text-green-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completado': return 'bg-green-100 text-green-800';
      case 'rechazado': return 'bg-red-100 text-red-800';
      case 'en_proceso': return 'bg-blue-100 text-blue-800';
      case 'pendiente': return 'bg-yellow-100 text-yellow-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  // Colors for temporal chart lines
  const operatorColors = [
    '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#f97316', '#84cc16'
  ];

  return (
    <div className="min-h-screen jira-theme p-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-4xl font-bold text-gray-900">Panel de Coordinación - Interplus</h1>
            <p className="text-gray-700 text-lg">Bienvenido, {currentUser?.username}</p>
            <div className="flex items-center gap-4 mt-2">
              <div className="flex items-center gap-2">
                <Circle className="w-3 h-3 fill-green-500 text-green-500" />
                <span className="text-sm text-green-600 font-semibold">
                  {onlineOperators.length} operadores en línea
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Circle className="w-3 h-3 fill-gray-400 text-gray-400" />
                <span className="text-sm text-gray-600">
                  {operators.length - onlineOperators.length} fuera de línea
                </span>
              </div>
              <div className="flex items-center gap-2">
                {isConnected ? (
                  <Wifi className="w-3 h-3 text-green-500" />
                ) : (
                  <WifiOff className="w-3 h-3 text-red-500" />
                )}
                <span className={`text-sm ${isConnected ? 'text-green-600' : 'text-red-600'}`}>
                  {isConnected ? 'Tiempo real activo' : 'Desconectado'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-3 h-3 text-blue-500" />
                <span className="text-sm text-blue-600">
                  Actualizado: {lastUpdated.toLocaleTimeString()}
                </span>
              </div>
              <Badge className="bg-purple-100 text-purple-800 text-xs">
                ⏰ Auto-limpieza 24h activa
              </Badge>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Button 
              onClick={handleExportExcel}
              variant="outline" 
              className="jira-button-secondary flex items-center gap-2"
              disabled={exportLoading}
            >
              <Download className={`w-4 h-4 ${exportLoading ? 'animate-pulse' : ''}`} />
              {exportLoading ? 'Generando...' : 'Descargar Excel (48h)'}
            </Button>
            <Button 
              onClick={loadData} 
              variant="outline" 
              className="jira-button-secondary flex items-center gap-2"
              disabled={loading}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Actualizando...' : 'Actualizar Dashboard'}
            </Button>
            <div className="relative">
              <Button variant="outline" className="jira-button-secondary relative">
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <Badge className="absolute -top-2 -right-2 bg-yellow-400 text-black text-xs">
                    {unreadCount}
                  </Badge>
                )}
              </Button>
            </div>
            <Button onClick={logout} variant="outline" className="jira-button-secondary flex items-center gap-2">
              <LogOut className="w-4 h-4" />
              Cerrar Sesión
            </Button>
          </div>
        </div>

        {message && (
          <Alert className={message.includes('✅') || message.includes('📊') ? 'mb-6 border-2 border-green-400 bg-green-50' : 'mb-6 border-2 border-red-400 bg-red-50'}>
            <AlertDescription className={message.includes('✅') || message.includes('📊') ? 'text-green-800 font-semibold' : 'text-red-800 font-semibold'}>
              <pre className="whitespace-pre-wrap font-mono text-xs">{message}</pre>
            </AlertDescription>
          </Alert>
        )}

        {/* Connection Status Alert */}
        {!isConnected && (
          <Alert className="mb-6 border-2 border-orange-400 bg-orange-50">
            <WifiOff className="w-4 h-4" />
            <AlertDescription className="text-orange-800 font-semibold">
              ⚠️ Conexión en tiempo real perdida. Los datos pueden no estar actualizados. 
              <Button 
                onClick={loadData} 
                variant="link" 
                className="p-0 ml-2 text-orange-800 underline"
                disabled={loading}
              >
                Actualizar ahora
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {/* Task Statistics */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Card className="jira-card border-gray-400">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg text-gray-800 flex items-center gap-2">
                <CheckSquare className="w-5 h-5" />
                Total TRFs
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-gray-800">{taskStats.total}</div>
              <div className="text-xs text-gray-600 mt-1">
                Hoy: {todayTasksCount} • {lastUpdated.toLocaleTimeString()}
              </div>
            </CardContent>
          </Card>

          <Card className="jira-card border-blue-400">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg text-blue-800 flex items-center gap-2">
                <Circle className="w-5 h-5 fill-blue-500 text-blue-500" />
                En Progreso
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-blue-800">{taskStats.inProgress}</div>
              <div className="text-xs text-blue-600 mt-1">
                Siendo procesados
              </div>
            </CardContent>
          </Card>

          <Card className="jira-card border-green-400">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg text-green-800 flex items-center gap-2">
                <CheckCircle className="w-5 h-5" />
                Completados
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-green-800">{taskStats.completed}</div>
              <div className="text-xs text-green-600 mt-1">
                Con números JOB (últimas 24h)
              </div>
            </CardContent>
          </Card>

          <Card className="jira-card border-red-400">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg text-red-800 flex items-center gap-2">
                <XCircle className="w-5 h-5" />
                Rechazados
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-red-800">{taskStats.rejected}</div>
              <div className="text-xs text-red-600 mt-1">
                Con números rechazo (últimas 24h)
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="import" className="space-y-6">
          <TabsList className="grid w-full grid-cols-5 bg-white border-2 border-yellow-400">
            <TabsTrigger value="import" className="flex items-center gap-2 data-[state=active]:bg-yellow-400 data-[state=active]:text-black">
              <CheckSquare className="w-4 h-4" />
              Importar TRFs
            </TabsTrigger>
            <TabsTrigger value="tasks" className="flex items-center gap-2 data-[state=active]:bg-yellow-400 data-[state=active]:text-black">
              <CheckSquare className="w-4 h-4" />
              Gestión de TRF ({filteredTasks.length})
            </TabsTrigger>
            <TabsTrigger value="operators" className="flex items-center gap-2 data-[state=active]:bg-yellow-400 data-[state=active]:text-black">
              <Users className="w-4 h-4" />
              Operadores ({onlineOperators.length}/{operators.length})
            </TabsTrigger>
            <TabsTrigger value="analytics" className="flex items-center gap-2 data-[state=active]:bg-yellow-400 data-[state=active]:text-black">
              <BarChart3 className="w-4 h-4" />
              Análisis
            </TabsTrigger>
            <TabsTrigger value="notifications" className="flex items-center gap-2 data-[state=active]:bg-yellow-400 data-[state=active]:text-black">
              <Bell className="w-4 h-4" />
              Notificaciones ({unreadCount})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="import" className="space-y-6">
            <ExcelUploader
              onTasksImported={handleTasksImported}
              operators={operators}
              onlineUsers={onlineUsers}
              currentUserId={currentUser?.id || ''}
            />
          </TabsContent>

          <TabsContent value="tasks" className="space-y-6">
            {/* ENHANCED: Detailed Individual Operator Assignments */}
            <Card className="jira-card">
              <CardHeader className="jira-header rounded-t-lg">
                <CardTitle className="text-black flex items-center gap-2">
                  <Target className="w-5 h-5" />
                  Asignaciones Detalladas por Operador Individual
                </CardTitle>
                <CardDescription className="text-gray-800">
                  Vista completa de todas las TRFs asignadas específicamente a cada operador • Actualizado: {lastUpdated.toLocaleTimeString()}
                  <br />
                  <span className="text-purple-600 font-medium">⏰ TRFs completadas/rechazadas se ocultan automáticamente después de 24 horas</span>
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6">
                <div className="space-y-6">
                  {detailedOperatorAssignments.map((operator) => (
                    <Card key={operator.operatorId} className="border-2 border-blue-200">
                      <CardHeader className="pb-3 bg-blue-50 rounded-t-lg">
                        <CardTitle className="text-lg text-gray-900 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Circle className={`w-3 h-3 ${operator.isOnline ? 'fill-green-500 text-green-500' : 'fill-gray-400 text-gray-400'}`} />
                            {operator.operatorName}
                            {operator.isOnline && <Badge className="bg-green-100 text-green-800 text-xs">En línea</Badge>}
                          </div>
                          <Badge className="bg-blue-600 text-white">
                            {operator.totalAsignadas} TRFs Asignadas
                          </Badge>
                        </CardTitle>
                        {operator.buyers.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-2">
                            <span className="text-sm text-gray-600 mr-2">Marcas:</span>
                            {operator.buyers.map(buyer => (
                              <Badge key={buyer} className="bg-purple-100 text-purple-800 text-xs">
                                {buyer}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </CardHeader>
                      <CardContent className="p-4">
                        {operator.allTasks.length > 0 ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
                            {operator.allTasks.map((task) => (
                              <div key={task.id} className="bg-gray-50 p-3 rounded-lg border">
                                <div className="flex justify-between items-start mb-2">
                                  <span className="font-medium text-sm">TRF #{task.numeroTRF}</span>
                                  <Badge className={getStatusColor(task.status)} size="sm">
                                    {task.status}
                                  </Badge>
                                </div>
                                <div className="space-y-1 text-xs">
                                  <div><strong>Marca:</strong> {task.buyer}</div>
                                  {task.vendor && <div><strong>Vendor:</strong> {task.vendor}</div>}
                                  <div className="flex gap-1 mt-2">
                                    <Badge className={getDifficultyColor(task.dificultad)} size="sm">
                                      {task.dificultad}
                                    </Badge>
                                    <Badge className={getPriorityColor(task.prioridad)} size="sm">
                                      {task.prioridad}
                                    </Badge>
                                  </div>
                                  {task.jobNumber && (
                                    <div className="text-green-600 font-medium">JOB: {task.jobNumber}</div>
                                  )}
                                  {task.rejectionNumber && (
                                    <div className="text-red-600 font-medium">Rechazo: {task.rejectionNumber}</div>
                                  )}
                                  <div className="text-gray-500">
                                    Creado: {new Date(task.createdAt).toLocaleDateString()}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-gray-600 text-center py-4">
                            No tiene TRFs asignadas actualmente
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="jira-card">
              <CardHeader className="jira-header rounded-t-lg">
                <div className="flex justify-between items-center">
                  <div>
                    <CardTitle className="text-black">Gestión de TRF - Vista con Filtros</CardTitle>
                    <CardDescription className="text-gray-800">
                      Total de TRF: {tasks.length} • Mostrando: {filteredTasks.length} • Auto-limpieza activa (24h)
                      <br />
                      <span className="text-purple-600 font-medium">⏰ Las TRFs completadas/rechazadas se ocultan automáticamente después de 24 horas (permanecen en BD)</span>
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Filter Buttons */}
                    <div className="flex items-center gap-2 mr-4">
                      <Filter className="w-4 h-4 text-gray-600" />
                      <Button
                        onClick={() => setTaskFilter('all')}
                        variant={taskFilter === 'all' ? 'default' : 'outline'}
                        size="sm"
                        className={taskFilter === 'all' ? 'bg-blue-600 text-white' : ''}
                      >
                        Todas ({tasks.length})
                      </Button>
                      <Button
                        onClick={() => setTaskFilter('completed')}
                        variant={taskFilter === 'completed' ? 'default' : 'outline'}
                        size="sm"
                        className={taskFilter === 'completed' ? 'bg-green-600 text-white' : ''}
                      >
                        Completadas ({taskStats.completed})
                      </Button>
                      <Button
                        onClick={() => setTaskFilter('rejected')}
                        variant={taskFilter === 'rejected' ? 'default' : 'outline'}
                        size="sm"
                        className={taskFilter === 'rejected' ? 'bg-red-600 text-white' : ''}
                      >
                        Rechazadas ({taskStats.rejected})
                      </Button>
                    </div>
                    <Button 
                      onClick={loadTasks} 
                      variant="outline" 
                      size="sm"
                      className="flex items-center gap-2"
                      disabled={loading}
                    >
                      <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                      Actualizar TRFs
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-96 overflow-y-auto">
                  {filteredTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      users={users}
                    />
                  ))}
                  {filteredTasks.length === 0 && (
                    <p className="text-gray-600 col-span-full text-center py-8">
                      {taskFilter === 'all' 
                        ? 'No hay TRF asignados aún. Usa la pestaña "Importar TRFs" para cargar desde Excel.'
                        : taskFilter === 'completed'
                        ? 'No hay TRFs completados en las últimas 24 horas.'
                        : 'No hay TRFs rechazados en las últimas 24 horas.'
                      }
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="operators" className="space-y-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold text-gray-900">
                Estado de Operadores - {onlineOperators.length} de {operators.length} en línea
              </h3>
              <Button 
                onClick={loadUsers} 
                variant="outline" 
                size="sm"
                className="flex items-center gap-2"
                disabled={loading}
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                Actualizar Estados
              </Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {operators.map((operator) => {
                const isOnline = onlineUsers.includes(operator.id);
                const operatorTasks = tasks.filter(task => task.assignedTo === operator.id);
                const activeTasks = operatorTasks.filter(task => 
                  task.status === 'pendiente' || task.status === 'en_proceso'
                );
                const completedToday = operatorTasks.filter(task => 
                  task.status === 'completado' && 
                  new Date(task.updatedAt || task.createdAt).toDateString() === new Date().toDateString()
                );

                return (
                  <Card key={operator.id} className="jira-card">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg text-gray-900 flex items-center gap-2">
                        <Circle className={`w-3 h-3 ${isOnline ? 'fill-green-500 text-green-500' : 'fill-gray-400 text-gray-400'}`} />
                        {operator.username}
                        {isOnline && <Badge className="bg-green-100 text-green-800 text-xs">En línea</Badge>}
                      </CardTitle>
                      <CardDescription>
                        {operator.buyers && operator.buyers.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {operator.buyers.map(buyer => (
                              <Badge key={buyer} className="bg-blue-100 text-blue-800 text-xs">
                                {buyer}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-gray-500">Sin buyers asignados</span>
                        )}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2">
                        <div className="flex justify-between">
                          <span className="text-sm text-gray-700 font-medium">TRFs Activos:</span>
                          <span className="font-bold text-blue-600">{activeTasks.length}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-sm text-gray-700 font-medium">Completados Hoy:</span>
                          <span className="font-bold text-green-600">{completedToday.length}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-sm text-gray-700 font-medium">Total TRFs:</span>
                          <span className="font-bold text-gray-800">{operatorTasks.length}</span>
                        </div>
                        {operator.lastSeen && (
                          <div className="text-xs text-gray-500 mt-2">
                            Última actividad: {new Date(operator.lastSeen).toLocaleString()}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="analytics" className="space-y-6">
            {/* NEW: Temporal TRF Analysis Chart */}
            <Card className="jira-card">
              <CardHeader className="jira-header rounded-t-lg">
                <div className="flex justify-between items-center">
                  <div>
                    <CardTitle className="text-black flex items-center gap-2">
                      <Calendar className="w-5 h-5" />
                      TRF Total por Operador (Evolución Temporal)
                    </CardTitle>
                    <CardDescription className="text-gray-800">
                      Análisis temporal de TRFs completadas y rechazadas por operador en las últimas 8 semanas • Actualizado: {lastUpdated.toLocaleTimeString()}
                    </CardDescription>
                  </div>
                  <Button 
                    onClick={loadData} 
                    variant="outline" 
                    size="sm"
                    className="flex items-center gap-2"
                    disabled={loading}
                  >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    Actualizar Análisis
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-6">
                <div className="h-96">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={temporalTRFData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="week" />
                      <YAxis />
                      <Tooltip 
                        formatter={(value, name) => {
                          const parts = name.toString().split('_');
                          const operatorName = parts[0];
                          const metric = parts[1];
                          return [value, `${operatorName} - ${metric === 'completadas' ? 'Completadas' : metric === 'rechazadas' ? 'Rechazadas' : 'Total'}`];
                        }}
                      />
                      {operators.map((operator, index) => (
                        <React.Fragment key={operator.id}>
                          <Line 
                            type="monotone" 
                            dataKey={`${operator.username}_completadas`} 
                            stroke={operatorColors[index % operatorColors.length]} 
                            strokeWidth={2}
                            name={`${operator.username}_completadas`}
                            strokeDasharray="0"
                          />
                          <Line 
                            type="monotone" 
                            dataKey={`${operator.username}_rechazadas`} 
                            stroke={operatorColors[index % operatorColors.length]} 
                            strokeWidth={2}
                            name={`${operator.username}_rechazadas`}
                            strokeDasharray="5 5"
                          />
                        </React.Fragment>
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-4 flex flex-wrap gap-4 text-xs">
                  {operators.map((operator, index) => (
                    <div key={operator.id} className="flex items-center gap-2">
                      <div 
                        className="w-3 h-3 rounded" 
                        style={{ backgroundColor: operatorColors[index % operatorColors.length] }}
                      />
                      <span>{operator.username}</span>
                      <span className="text-gray-500">(—— Completadas, - - - Rechazadas)</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Operator Performance Overview */}
            <Card className="jira-card">
              <CardHeader className="jira-header rounded-t-lg">
                <div className="flex justify-between items-center">
                  <div>
                    <CardTitle className="text-black flex items-center gap-2">
                      <Award className="w-5 h-5" />
                      Rendimiento Total por Operador
                    </CardTitle>
                    <CardDescription className="text-gray-800">
                      Análisis completo de TRFs totales, completadas y rechazadas por operador
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-6">
                <div className="h-96">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={operatorChartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="operatorName" />
                      <YAxis />
                      <Tooltip 
                        formatter={(value, name) => [value, name === 'totalAsignadas' ? 'Total Asignadas' : name === 'completadas' ? 'Completadas' : name === 'rechazadas' ? 'Rechazadas' : name]}
                      />
                      <Bar dataKey="totalAsignadas" fill="#6b7280" name="Total Asignadas" />
                      <Bar dataKey="completadas" fill="#10b981" name="Completadas" />
                      <Bar dataKey="rechazadas" fill="#ef4444" name="Rechazadas" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* Performance Metrics Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {operatorPerformanceData.map((operator) => (
                <Card key={operator.id} className="jira-card border-2 border-purple-200">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-lg text-gray-900 flex items-center gap-2">
                      <Circle className={`w-3 h-3 ${operator.isOnline ? 'fill-green-500 text-green-500' : 'fill-gray-400 text-gray-400'}`} />
                      {operator.name}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div className="flex justify-between">
                        <span className="text-sm text-gray-700 font-medium">Total TRFs:</span>
                        <span className="font-bold text-gray-800">{operator.totalTasks}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-green-600 font-medium">Completadas:</span>
                        <span className="font-bold text-green-600">{operator.completedTasks}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-red-600 font-medium">Rechazadas:</span>
                        <span className="font-bold text-red-600">{operator.rejectedTasks}</span>
                      </div>
                      <div className="flex justify-between border-t pt-2">
                        <span className="text-sm text-purple-700 font-medium">Tasa Éxito:</span>
                        <span className="font-bold text-purple-600">{operator.successRate}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-blue-700 font-medium">Tiempo Prom:</span>
                        <span className="font-bold text-blue-600">{operator.avgCompletionTime}h</span>
                      </div>
                      {operator.buyers.length > 0 && (
                        <div className="pt-2 border-t">
                          <span className="text-xs text-gray-600">Marcas: {operator.buyers.slice(0, 2).join(', ')}{operator.buyers.length > 2 ? '...' : ''}</span>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="notifications" className="space-y-6">
            <Card className="jira-card">
              <CardHeader className="jira-header rounded-t-lg">
                <CardTitle className="text-black">Notificaciones del Sistema</CardTitle>
                <CardDescription className="text-gray-800">
                  Actualizaciones de estado de TRF con detalles de JOB y rechazo • {unreadCount} sin leer
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6">
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {myNotifications.length === 0 ? (
                    <p className="text-gray-600 text-center py-8">No hay notificaciones</p>
                  ) : (
                    myNotifications.map((notification) => (
                      <div 
                        key={notification.id} 
                        className={`p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                          notification.read 
                            ? 'bg-gray-100 border-gray-300' 
                            : 'bg-yellow-50 border-yellow-400'
                        }`}
                        onClick={() => markAsRead(notification.id)}
                      >
                        <p className="text-gray-800 font-medium">{notification.message}</p>
                        <p className="text-sm text-gray-600 mt-1">
                          {new Date(notification.createdAt).toLocaleString()}
                        </p>
                        {!notification.read && (
                          <Badge className="bg-yellow-400 text-black text-xs mt-2">
                            Nueva
                          </Badge>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};