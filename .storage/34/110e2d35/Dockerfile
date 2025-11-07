# Etapa de build: compila la app con pnpm y Vite
FROM node:20-alpine AS builder
WORKDIR /app

# Habilita corepack para pnpm
RUN corepack enable

# Copia manifest y hace install
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install --frozen-lockfile

# Copia el resto del código y compila
COPY . .
# IMPORTANTE: VITE_* se inyectan en build. Si usas OpenShift, pon estas vars en la BuildConfig o crea .env.production antes de compilar.
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
ENV VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY}
RUN pnpm run build

# Etapa runtime: sirve el build estático con Nginx en 8080 (estándar OpenShift)
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]