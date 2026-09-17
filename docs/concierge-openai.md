# Concierge visual con OpenAI

Implementado en `pilitas-sales-room`. Se integró el motor de la carpeta hermana sin reemplazar el diseño de la sala actual.

## Activar con Ollama Local (RTX 5080) — 100% Gratis y Offline

Para correr la IA completamente en tu máquina con tu GPU sin pagar API de OpenAI:

1. Instala Ollama desde [ollama.com](https://ollama.com) y descarga el modelo en tu terminal:
   ```bash
   ollama run qwen2.5:14b
   ```
2. En tu archivo `.dev.vars` (en la raíz del proyecto), activa las siguientes variables:
   ```env
   CONCIERGE_OPENAI_ENABLED=true
   OPENAI_BASE_URL=http://localhost:11434/v1
   OPENAI_MODEL=qwen2.5:14b
   OPENAI_API_KEY=ollama
   ```
3. Ejecuta `npm run dev` y prueba en el chat del Concierge.

## Activar con OpenAI en la Nube

1. Copia `.dev.vars.example` a `.dev.vars` en la raíz de este proyecto.
2. Completa `OPENAI_API_KEY` con tu clave de OpenAI. Está excluido de Git. No uses `VITE_` para la clave.
3. Deja `OPENAI_MODEL=gpt-4.1-mini` o `gpt-4o-mini` y asegúrate de no definir `OPENAI_BASE_URL` (o poner `https://api.openai.com/v1`).
4. Inicia `npm run dev`. El Worker local carga `.dev.vars`.
5. Abre el asistente y escribe: **«Muéstrame la residencia 401, ilumínala y después abre su plano y explícalo»**.
6. El encabezado indicará **OpenAI** después de una respuesta válida. **Asistente local** indica que no hay clave; **IA no disponible · asistente local** indica que falló la petición o la validación.

## Qué controla

- Fachada, selección e iluminación de residencias y amenidades.
- Inventario, planos individuales y generales, versiones del plano, interiores y fotografías.
- Apertura del mapa y de los recorridos 360 disponibles.
- Idioma y moneda.
- Secuencias de hasta ocho pasos por pregunta, mostrando cada vista antes de narrarla.
- Visita guiada local, disponible sin clave.

El modelo recibe el mensaje, los últimos 12 mensajes, el estado visible, los datos del catálogo y el inventario consultado por el servidor. Los precios enviados por el navegador no se consideran una fuente autorizada. Si la hoja falla, el contexto indica que se usa el catálogo de respaldo.

Cada acción se valida antes de ejecutarla. Una acción fallida detiene la secuencia; no se narra como si hubiese tenido éxito. Una nueva pregunta o **Detener** cancela la respuesta anterior. La navegación manual interrumpe la presentación.

## Voz y controles

Pulsa **Activar voz** para escuchar mediante la voz del navegador/sistema. Esta implementación no utiliza OpenAI Realtime ni voces de OpenAI. La disponibilidad y calidad de voz y dictado dependen del navegador. **Hablar** solicita acceso al micrófono únicamente cuando lo pulsas; también puedes usar el teclado.

Los planos, galerías y mapas incluyen un panel **Concierge · preguntar y escuchar** para preguntar y detener la explicación sin salir de la vista. La secuencia espera a que termine la narración; con voz desactivada deja tiempo para leer.

## Publicación

La clave debe residir en un servidor. En el Worker configura `OPENAI_API_KEY` como secreto y `OPENAI_MODEL` como variable del alojamiento. El punto de entrada del Worker pasa esos valores directamente a `/api/concierge`. No se publicaron cambios ni se configuró una clave real durante esta implementación.

Si mantienes GitHub Pages para la interfaz:

1. Aloja el backend de este proyecto en un servicio con servidor/Worker.
2. Configura `CONCIERGE_ALLOWED_ORIGINS` con el origen exacto de Pages, por ejemplo `https://madininv-collab.github.io` (sin ruta final).
3. Configura la variable de GitHub Actions `CONCIERGE_API_URL` con `https://TU_BACKEND/api/concierge` y recompila la página.

`SALES_ASSISTANT_API_URL` corresponde al antiguo chat de texto y no activa el nuevo motor visual. La compilación estática no contiene el endpoint ni la clave.

El gateway limita cuerpo, historial, cantidad de acciones, duración de la llamada y solicitudes por instancia. Para tráfico público, complementa con límites globales del alojamiento y del proyecto de OpenAI: el límite en memoria no es una cuota distribuida.

## Verificación y límites

`npm run verify` verifica lint, tipos, compilación y pruebas; `npm run build:pages` verifica la salida estática. Las pruebas del proveedor usan respuestas simuladas con el formato de Responses, incluyendo acciones inválidas, cancelación y errores del servicio. No sustituyen una prueba real con una clave y un modelo habilitado en tu cuenta.

No puede navegar dentro del visor 360 de terceros, enviar mensajes a ventas ni confirmar citas o reservas. Puede abrir las vistas disponibles y explicar datos conocidos. No interpreta visualmente imágenes de planos: resalta el plano completo; no inventa posiciones de habitaciones.
