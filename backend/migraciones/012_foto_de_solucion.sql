-- Foto de la solucion (version 6.1): el operador puede adjuntar una foto al marcar un problema como resuelto, y cada
-- persona que lo reporto la ve en "Mis reportes". Una por problema (se guarda en el reporte principal). Es una foto del
-- trabajo del municipio: no pertenece a ningun participante ni cuenta en el limite de fotos del reporte.
CREATE TABLE IF NOT EXISTS fotos_solucion (
    reporte_id   INTEGER PRIMARY KEY REFERENCES reportes(id) ON DELETE CASCADE,
    usuario_id   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    bytes        INTEGER NOT NULL,
    datos        BYTEA,
    clave_objeto TEXT,
    creada_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (datos IS NOT NULL OR clave_objeto IS NOT NULL)
);
