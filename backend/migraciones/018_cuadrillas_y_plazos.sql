-- 6.9: quien va a cada lugar. El operador asigna un problema a una cuadrilla (cuenta nueva) o a una persona sin cuenta; la
-- cuadrilla ve solo lo suyo y marca si termino o si no se pudo. Tambien: plazos por tipo, los casos que el visualizador pide
-- poner primero y la opinion de quien reporto cuando el Municipio dice que ya esta arreglado.

-- ---------- cuentas de cuadrilla ----------
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_check CHECK (rol IN ('visualizador', 'operador', 'administrador', 'cuadrilla'));
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS area TEXT NOT NULL DEFAULT '' CHECK (length(area) <= 60);   -- de que se encarga; '' = de todo

-- ---------- asignaciones ----------
CREATE TABLE IF NOT EXISTS asignaciones (
    id             SERIAL PRIMARY KEY,
    reporte_id     INTEGER NOT NULL REFERENCES reportes(id) ON DELETE CASCADE,       -- siempre el reporte principal del problema
    cuadrilla_id   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,               -- vacio = una persona sin cuenta
    encargado      TEXT NOT NULL CHECK (length(encargado) BETWEEN 1 AND 80),         -- el nombre, aunque despues se borre la cuenta
    asignado_por   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    para           DATE NOT NULL,
    indicacion     TEXT NOT NULL DEFAULT '' CHECK (length(indicacion) <= 280),
    -- pendiente: la cuadrilla tiene que ir; terminada: dice que ya lo arreglo y falta que el operador lo confirme
    estado         TEXT NOT NULL DEFAULT 'pendiente'
                   CHECK (estado IN ('pendiente', 'terminada', 'cerrada', 'no_se_pudo', 'devuelta', 'quitada')),
    motivo         TEXT CHECK (motivo IN ('falta_material', 'no_encontrado', 'otra_area', 'volver', 'sin_novedades', 'cuenta_cerrada')),
    nota           TEXT NOT NULL DEFAULT '' CHECK (length(nota) <= 280),
    creada_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- un problema tiene como mucho una asignacion viva: lo cuida la base, aunque dos operadores asignen a la vez
CREATE UNIQUE INDEX IF NOT EXISTS ux_asignaciones_viva ON asignaciones (reporte_id) WHERE estado IN ('pendiente', 'terminada');
CREATE INDEX IF NOT EXISTS idx_asignaciones_cuadrilla ON asignaciones (cuadrilla_id, estado, para);
CREATE INDEX IF NOT EXISTS idx_asignaciones_reporte ON asignaciones (reporte_id, id DESC);

-- lo que habia antes de cada cambio, para poder deshacerlo si fue un toque sin querer
ALTER TABLE historial_atencion ADD COLUMN IF NOT EXISTS antes JSONB;

-- ---------- casos que el visualizador pide poner primero ----------
CREATE TABLE IF NOT EXISTS pedidos_primero (
    reporte_id INTEGER PRIMARY KEY REFERENCES reportes(id) ON DELETE CASCADE,
    usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    motivo     TEXT NOT NULL CHECK (motivo IN ('peligroso', 'vecinos', 'plazo')),
    pedido_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- «¿quedo bien?»: lo responde quien reporto, una vez por cada cierre ----------
CREATE TABLE IF NOT EXISTS opiniones_arreglo (
    reporte_id      INTEGER NOT NULL REFERENCES reportes(id) ON DELETE CASCADE,       -- el principal
    participante_id TEXT NOT NULL REFERENCES participantes(id) ON DELETE CASCADE,
    quedo_bien      BOOLEAN NOT NULL,
    opinado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (reporte_id, participante_id)
);

-- ---------- la meta unica pasa a ser un plazo por tipo ----------
-- si el administrador habia cambiado los 15 dias, ese numero queda como plazo de todos los tipos y desde ahi los ajusta
INSERT INTO ajustes_sistema (clave, valor, usuario_id, cambiado_en)
SELECT 'plazos.' || t, a.valor, a.usuario_id, now() FROM ajustes_sistema a
CROSS JOIN unnest(ARRAY['bache', 'luminaria_danada', 'basura', 'agua', 'veredas', 'transito', 'otro']) AS t
WHERE a.clave = 'metas.dias_para_resolver' ON CONFLICT (clave) DO NOTHING;
DELETE FROM ajustes_sistema WHERE clave = 'metas.dias_para_resolver';

-- la Bandeja ordena por los que mas esperan
CREATE INDEX IF NOT EXISTS idx_reportes_bandeja ON reportes (estado_atencion, recibido_en) WHERE principal_id IS NULL;
