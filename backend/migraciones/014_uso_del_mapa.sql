-- Cuantos mosaicos de Google se pidieron cada mes (version 6.2). Con esto el servidor deja de usar Google al llegar al tope
-- mensual (por defecto 90.000, por debajo de los 100.000 gratis) y pasa solo a CARTO u OpenStreetMap hasta el mes siguiente.
-- Vive en la base y no en memoria para que el conteo no se pierda cuando el servidor reinicia.
CREATE TABLE IF NOT EXISTS uso_mapa (
    mes       TEXT NOT NULL,
    proveedor TEXT NOT NULL,
    pedidos   BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (mes, proveedor)
);
