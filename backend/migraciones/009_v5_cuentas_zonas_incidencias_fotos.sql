-- Version 5.0: cuentas con contrasena y cuatro roles, participantes como tabla propia, hasta 5 fotos por reporte,
-- zonas (poligonos PostGIS), seguimiento de incidencias y archivo de datos antiguos.
-- Se puede aplicar sobre una base de la version 4.x: conserva todos los reportes, fotos y encuestas.

-- ---------- participantes: una fila por codigo (relacion uno a muchos con reportes y encuestas) ----------
ALTER TABLE participantes_tokens RENAME TO participantes;
ALTER TABLE participantes RENAME COLUMN participante_id TO id;
ALTER TABLE participantes ALTER COLUMN token_hash DROP NOT NULL;
INSERT INTO participantes (id) SELECT DISTINCT participante_id FROM reportes ON CONFLICT (id) DO NOTHING;
INSERT INTO participantes (id) SELECT DISTINCT participante_id FROM encuestas ON CONFLICT (id) DO NOTHING;
ALTER TABLE participantes ADD CONSTRAINT ck_participantes_id CHECK (id ~ '^[A-Za-z0-9_-]{3,40}$') NOT VALID;
-- al borrar un participante (derecho a retirarse) se borran solos sus reportes, fotos, historial y encuestas
ALTER TABLE reportes ADD CONSTRAINT fk_reportes_participante FOREIGN KEY (participante_id) REFERENCES participantes(id) ON DELETE CASCADE;
ALTER TABLE encuestas ADD CONSTRAINT fk_encuestas_participante FOREIGN KEY (participante_id) REFERENCES participantes(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS ux_encuestas_participante ON encuestas (participante_id);

-- ---------- fotos: de una por reporte (reportes.foto_id) a varias (fotos.reporte_id, maximo 5) ----------
ALTER TABLE fotos ADD COLUMN reporte_id INTEGER;
ALTER TABLE fotos ADD COLUMN orden SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE fotos ADD COLUMN bytes INTEGER;
ALTER TABLE fotos ADD COLUMN clave_objeto TEXT;                 -- si la foto vive en un almacen externo (S3, R2, B2)
ALTER TABLE fotos ADD COLUMN creada_en TIMESTAMPTZ NOT NULL DEFAULT now();
UPDATE fotos f SET reporte_id = r.id FROM reportes r WHERE r.foto_id = f.id;
DELETE FROM fotos WHERE reporte_id IS NULL;                     -- fotos sueltas que ya no tenian reporte
UPDATE fotos SET bytes = length(datos);
ALTER TABLE fotos ALTER COLUMN reporte_id SET NOT NULL;
ALTER TABLE fotos ALTER COLUMN bytes SET NOT NULL;
ALTER TABLE fotos ALTER COLUMN datos DROP NOT NULL;
ALTER TABLE fotos ADD CONSTRAINT fk_fotos_reporte FOREIGN KEY (reporte_id) REFERENCES reportes(id) ON DELETE CASCADE;
ALTER TABLE fotos ADD CONSTRAINT ck_fotos_orden CHECK (orden BETWEEN 1 AND 5);
ALTER TABLE fotos ADD CONSTRAINT ck_fotos_contenido CHECK (datos IS NOT NULL OR clave_objeto IS NOT NULL);
CREATE UNIQUE INDEX ux_fotos_reporte_orden ON fotos (reporte_id, orden);

ALTER TABLE reportes ADD COLUMN num_fotos SMALLINT NOT NULL DEFAULT 0;
UPDATE reportes r SET num_fotos = (SELECT count(*) FROM fotos f WHERE f.reporte_id = r.id);
ALTER TABLE reportes DROP COLUMN foto_id;

-- el contador de fotos del reporte se mantiene solo (sirve para la calidad y para las listas sin unir tablas)
CREATE OR REPLACE FUNCTION mcs_contar_fotos() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE reportes SET num_fotos = num_fotos + 1 WHERE id = NEW.reporte_id;
    ELSE
        UPDATE reportes SET num_fotos = greatest(num_fotos - 1, 0) WHERE id = OLD.reporte_id;
    END IF;
    RETURN NULL;
END
$$ LANGUAGE plpgsql;
CREATE TRIGGER tr_fotos_contar AFTER INSERT OR DELETE ON fotos FOR EACH ROW EXECUTE FUNCTION mcs_contar_fotos();

-- ---------- zonas (barrios, sectores o parroquias) para filtrar ----------
CREATE TABLE zonas (
    id SERIAL PRIMARY KEY,
    nombre TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
    geom geometry(MultiPolygon, 4326) NOT NULL,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_zonas_nombre ON zonas (lower(nombre));
CREATE INDEX idx_zonas_geom ON zonas USING GIST (geom);

ALTER TABLE reportes ADD COLUMN zona_id INTEGER REFERENCES zonas(id) ON DELETE SET NULL;
CREATE INDEX idx_reportes_zona ON reportes (zona_id, recibido_en);

-- cada reporte queda en la zona mas pequena que lo contiene (si hay zonas superpuestas)
CREATE OR REPLACE FUNCTION mcs_asignar_zona() RETURNS trigger AS $$
BEGIN
    NEW.zona_id := (SELECT z.id FROM zonas z WHERE ST_Covers(z.geom, NEW.ubicacion::geometry)
                    ORDER BY ST_Area(z.geom), z.id LIMIT 1);
    RETURN NEW;
END
$$ LANGUAGE plpgsql;
CREATE TRIGGER tr_reportes_zona BEFORE INSERT OR UPDATE OF ubicacion ON reportes FOR EACH ROW EXECUTE FUNCTION mcs_asignar_zona();

-- zonas iniciales: la zona del piloto dividida en 9 sectores. El administrador las reemplaza por barrios reales (GeoJSON).
INSERT INTO zonas (nombre, geom)
SELECT n.nombre, ST_Multi(ST_MakeEnvelope(-79.22 + c.i * (0.035 / 3), -3.975 - (f.j + 1) * (0.035 / 3),
                                         -79.22 + (c.i + 1) * (0.035 / 3), -3.975 - f.j * (0.035 / 3), 4326))
FROM (VALUES (0), (1), (2)) AS f(j)
CROSS JOIN (VALUES (0), (1), (2)) AS c(i)
JOIN (VALUES (0, 0, 'Sector Noroeste'), (0, 1, 'Sector Norte'), (0, 2, 'Sector Noreste'),
             (1, 0, 'Sector Oeste'), (1, 1, 'Sector Centro'), (1, 2, 'Sector Este'),
             (2, 0, 'Sector Suroeste'), (2, 1, 'Sector Sur'), (2, 2, 'Sector Sureste')) AS n(j, i, nombre)
  ON n.j = f.j AND n.i = c.i;
UPDATE reportes r SET zona_id = (SELECT z.id FROM zonas z WHERE ST_Covers(z.geom, r.ubicacion::geometry)
                                 ORDER BY ST_Area(z.geom), z.id LIMIT 1);

-- ---------- cuentas del equipo (visualizador, operador, administrador) ----------
CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    usuario TEXT NOT NULL CHECK (usuario ~ '^[a-z0-9._-]{3,40}$'),
    nombre TEXT NOT NULL DEFAULT '' CHECK (length(nombre) <= 80),
    rol TEXT NOT NULL CHECK (rol IN ('visualizador', 'operador', 'administrador')),
    clave_hash TEXT NOT NULL,
    clave_version INTEGER NOT NULL DEFAULT 1,
    debe_cambiar_clave BOOLEAN NOT NULL DEFAULT true,
    activo BOOLEAN NOT NULL DEFAULT true,
    intentos_fallidos SMALLINT NOT NULL DEFAULT 0,
    bloqueado_hasta TIMESTAMPTZ,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    ultimo_acceso TIMESTAMPTZ
);
CREATE UNIQUE INDEX ux_usuarios_usuario ON usuarios (lower(usuario));

-- sesiones abiertas: permite cerrarlas al instante (salir, cambio de clave, cuenta desactivada) aunque haya varios servidores
CREATE TABLE sesiones (
    jti TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    vence_en TIMESTAMPTZ NOT NULL,
    ultima_actividad TIMESTAMPTZ NOT NULL DEFAULT now(),
    revocada BOOLEAN NOT NULL DEFAULT false,
    ip_huella TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_sesiones_usuario ON sesiones (usuario_id);
CREATE INDEX idx_sesiones_vence ON sesiones (vence_en);

ALTER TABLE eventos ADD COLUMN usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL;

-- ---------- incidencias: seguimiento de cada reporte por el municipio ----------
ALTER TABLE reportes ADD COLUMN estado_atencion TEXT NOT NULL DEFAULT 'nuevo'
    CHECK (estado_atencion IN ('nuevo', 'en_atencion', 'resuelto', 'no_procede'));
ALTER TABLE reportes ADD COLUMN prioridad TEXT NOT NULL DEFAULT 'media' CHECK (prioridad IN ('baja', 'media', 'alta'));
ALTER TABLE reportes ADD COLUMN atencion_actualizada_en TIMESTAMPTZ;
CREATE INDEX idx_reportes_atencion ON reportes (estado_atencion, recibido_en DESC)
    WHERE estado_atencion IN ('nuevo', 'en_atencion');

CREATE TABLE historial_atencion (
    id BIGSERIAL PRIMARY KEY,
    reporte_id INTEGER NOT NULL REFERENCES reportes(id) ON DELETE CASCADE,
    cuando TIMESTAMPTZ NOT NULL DEFAULT now(),
    usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    estado_anterior TEXT NOT NULL,
    estado_nuevo TEXT NOT NULL,
    prioridad TEXT NOT NULL,
    nota TEXT NOT NULL DEFAULT '' CHECK (length(nota) <= 500)
);
CREATE INDEX idx_historial_reporte ON historial_atencion (reporte_id, cuando);

-- ---------- archivo de datos antiguos (antes de borrar algo, debe existir su archivo descargado) ----------
CREATE TABLE archivos_retencion (
    id SERIAL PRIMARY KEY,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    antes_de TIMESTAMPTZ NOT NULL,
    reportes INTEGER NOT NULL,
    fotos INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    purgado_en TIMESTAMPTZ
);

-- consultas de tiempo: por dia de captura y por hora del dia
CREATE INDEX IF NOT EXISTS idx_reportes_fecha_dispositivo ON reportes (fecha_dispositivo);
