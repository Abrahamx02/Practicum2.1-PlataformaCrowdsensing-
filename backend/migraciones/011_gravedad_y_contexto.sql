-- Datos que hacen al reporte mas util para investigar y para atender (version 5.2).
--   gravedad: lo que la persona percibe (1 molesta, 2 dificulta el paso o el uso, 3 es un peligro). Un toque en la app.
--             Define la prioridad inicial y permite comparar lo percibido con lo que decide el municipio.
--   duracion_s: segundos entre elegir el tipo de problema y enviar. Mide la facilidad de uso sin preguntar nada.
--   ajuste_m: cuanto movio la persona el pin respecto del GPS (0 si no lo movio). Ayuda a medir la exactitud.
--   canal: desde donde llego (web en el navegador, pwa instalada en la pantalla de inicio, app de Android o iOS).
--   version_app: version de la app que lo envio, para separar datos de versiones distintas.
-- Todos son opcionales: los reportes viejos y los que llegan por CSV siguen siendo validos.
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS gravedad SMALLINT CHECK (gravedad BETWEEN 1 AND 3);
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS duracion_s INTEGER CHECK (duracion_s BETWEEN 0 AND 86400);
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS ajuste_m REAL CHECK (ajuste_m >= 0);
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS canal TEXT CHECK (canal IN ('web', 'pwa', 'app'));
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS version_app TEXT CHECK (char_length(version_app) <= 20);
CREATE INDEX IF NOT EXISTS idx_reportes_gravedad ON reportes (gravedad) WHERE gravedad IS NOT NULL;
