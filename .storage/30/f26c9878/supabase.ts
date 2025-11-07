import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://hdfxxtjcjnalxbnupbsg.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhkZnh4dGpjam5hbHhibnVwYnNnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTg5MTY3MTgsImV4cCI6MjA3NDQ5MjcxOH0.nWQRl6d54AdxZ1BEJV7ztf83UnjzIKu2RRI43BLf8Dw'

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false
  },
  global: {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*'
    }
  }
})

// Función para inicializar usuarios por defecto
export const initializeDefaultUsers = async () => {
  try {
    // Verificar si ya existen usuarios
    const { data: existingUsers, error: checkError } = await supabase
      .from('app_4c04c1770d_users')
      .select('*')
      .limit(1);

    if (checkError) {
      console.error('Error checking users:', checkError);
      return false;
    }

    // Si no hay usuarios, crear los usuarios por defecto
    if (!existingUsers || existingUsers.length === 0) {
      const defaultUsers = [
        {
          username: 'admin',
          password: 'admin',
          role: 'admin',
          buyers: []
        },
        {
          username: 'coordinador',
          password: 'coordinador',
          role: 'coordinador',
          buyers: []
        },
        {
          username: 'operador',
          password: 'operador',
          role: 'operador',
          buyers: ['Zara', 'H&M', 'Nike']
        }
      ];

      const { error: insertError } = await supabase
        .from('app_4c04c1770d_users')
        .insert(defaultUsers);

      if (insertError) {
        console.error('Error creating default users:', insertError);
        return false;
      }

      console.log('Default users created successfully');
      return true;
    }

    console.log('Users already exist');
    return true;
  } catch (error) {
    console.error('Error initializing users:', error);
    return false;
  }
};

export type Database = {
  public: {
    Tables: {
      app_4c04c1770d_users: {
        Row: {
          id: string
          username: string
          password: string
          role: 'admin' | 'coordinador' | 'operador'
          buyers: string[]
          created_at: string
        }
        Insert: {
          id?: string
          username: string
          password: string
          role: 'admin' | 'coordinador' | 'operador'
          buyers?: string[]
          created_at?: string
        }
        Update: {
          id?: string
          username?: string
          password?: string
          role?: 'admin' | 'coordinador' | 'operador'
          buyers?: string[]
          created_at?: string
        }
      }
      app_4c04c1770d_tasks: {
        Row: {
          id: string
          task_number: string
          buyer: string
          assigned_to: string
          status: 'pendiente' | 'en_proceso' | 'completado' | 'rechazado'
          created_at: string
          updated_at: string
          notes?: string
        }
        Insert: {
          id?: string
          task_number: string
          buyer: string
          assigned_to: string
          status?: 'pendiente' | 'en_proceso' | 'completado' | 'rechazado'
          created_at?: string
          updated_at?: string
          notes?: string
        }
        Update: {
          id?: string
          task_number?: string
          buyer?: string
          assigned_to?: string
          status?: 'pendiente' | 'en_proceso' | 'completado' | 'rechazado'
          created_at?: string
          updated_at?: string
          notes?: string
        }
      }
    }
  }
}