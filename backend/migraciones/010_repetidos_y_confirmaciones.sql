-- Reportes del mismo problema. Si varias personas reportan el mismo bache, no son datos "malos": confirman el problema.
-- El primero queda como reporte principal y los demas apuntan a el (principal_id). Asi:
--   - la bandeja del municipio muestra un solo problema con sus confirmaciones, no diez filas iguales;
--   - el dataset depurado tiene una fila por problema y cuenta cuantas personas lo confirmaron;
--   - ningun reporte se borra: todo queda en el dataset crudo para auditar.
-- El repetido de la misma persona en pocos minutos (doble envio) sigue marcandose como "duplicado" y se descarta.
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS principal_id INTEGER REFERENCES reportes(id) ON DELETE SET NULL;
ALTER TABLE reportes DROP CONSTRAINT IF EXISTS reportes_principal_distinto;
ALTER TABLE reportes ADD CONSTRAINT reportes_principal_distinto CHECK (principal_id IS NULL OR principal_id <> id);
CREATE INDEX IF NOT EXISTS idx_reportes_principal ON reportes (principal_id) WHERE principal_id IS NOT NULL;
