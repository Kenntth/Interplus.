Despliegue en OpenShift (paso a paso)

Requisitos:
- Proyecto en OpenShift (ej: interplus).
- Dockerfile y nginx.conf ya están en la raíz del proyecto (/workspace/shadcn-ui).
- Credenciales Supabase (ya incluidas en .env.production y en Secret para OpenShift).

Opción A: Consola Web (guiada)
1) Crear/usar Proyecto:
   - Create Project -> interplus
2) Import from Dockerfile:
   - Add -> Import from Dockerfile (apunta al repo/carpeta con Dockerfile)
   - Se crea BuildConfig (estrategia Docker)
3) Variables de entorno en Build:
   - En la Build, pestaña Environment:
     - (Opcional) Ya están en buildconfig.yaml si lo aplicas por CLI
     - Si las agregas aquí, haz un Rebuild para que Vite las incluya
4) Despliegue:
   - Usa la imagen interplus:latest (ImageStream) para crear el Deployment
   - Asegura puerto 8080
   - En Environment del Deployment, puedes montar el Secret "supabase" (si aplicaste secret.yaml)
5) Exponer:
   - Ve al Service -> Expose to Route -> copia la URL pública
6) Probar:
   - Abre la URL, login y prueba "Descargar Excel (48h)"

Opción B: Línea de comandos (CLI)
1) Inicia sesión y crea proyecto:
   oc login https://TU_CLUSTER_URL --token=TU_TOKEN
   oc new-project interplus

2) Aplica manifiestos (supabase, imagen, build, despliegue, servicio y route):
   cd /workspace/shadcn-ui
   oc apply -f openshift/secret.yaml
   oc apply -f openshift/imagestream.yaml
   oc apply -f openshift/buildconfig.yaml

3) Compila la imagen desde tu código actual:
   oc start-build interplus --from-dir=. --follow

4) Despliega y expón:
   oc apply -f openshift/deployment.yaml
   oc apply -f openshift/service.yaml
   oc apply -f openshift/route.yaml

5) Obtén la URL pública:
   oc get route interplus -o jsonpath='{.spec.host}'

Notas:
- El Deployment referencia la imagen interna: image-registry.openshift-image-registry.svc:5000/interplus/interplus:latest.
  Si tu proyecto no se llama "interplus", cambia ese nombre en deployment.yaml por el de tu proyecto.
- Vite inyecta variables VITE_* al build. Si cambias las variables después, haz un rebuild (start-build) para que queden en el bundle.
- En MGX: recuerda hacer clic en el botón "Supabase" arriba a la derecha para conectar con tu URL y anon key.