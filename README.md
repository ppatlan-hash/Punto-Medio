# Mapa de Negociación

App web para abogados que negocian contratos por correo y comentarios en documentos. Pegas el hilo, la app ordena cada tema en una tabla (tu posición, la de la contraparte, estado, riesgo y siguiente acción) y prepara un borrador de correo para la siguiente ronda.

Hecha con React, Vite y Tailwind. El análisis lo hace Claude (API de Anthropic) desde una función serverless en Vercel, así que la API key nunca llega al navegador. Sin API key, la app funciona en modo demostración con un caso de ejemplo.

## Probarla en tu computadora

Necesitas Node.js 18 o más reciente.

```
npm install
npm run dev
```

Se abre en http://localhost:5173. En local corre en modo demostración, porque `npm run dev` no ejecuta la carpeta `api/`. Para probar el análisis real en local usa `npx vercel dev`.

## Subirla a Vercel

1. Crea un repositorio en GitHub y sube esta carpeta.
2. En vercel.com, entra con tu cuenta de GitHub y elige "Add New… → Project". Importa el repositorio. Vercel detecta Vite solo; no hay que cambiar nada.
3. En "Environment Variables" agrega `ANTHROPIC_API_KEY` con tu llave de https://console.anthropic.com (sección API Keys).
4. Dale "Deploy". En un par de minutos tienes la liga pública.

Si cambias la API key después, vuelve a desplegar para que tome efecto.

## Historial con Supabase (opcional)

Sin Supabase la app funciona igual; solo no aparece el historial.

1. Crea un proyecto en supabase.com.
2. Ve a SQL Editor, pega el contenido de `supabase.sql` y dale Run.
3. En Project Settings → API copia la URL y la anon key.
4. En Vercel agrega las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` y vuelve a desplegar.

La app guarda solo el análisis (temas, estados y correo), nunca el texto original que se pega, para no dejar información confidencial en la base de datos.

## Estructura

- `src/App.jsx`: las tres pantallas (captura, mapa y correo).
- `src/ejemplo.js`: caso ficticio de un broker de transporte y su análisis precargado.
- `api/analizar.js`: función que llama a Claude con las instrucciones de análisis y valida el JSON.
