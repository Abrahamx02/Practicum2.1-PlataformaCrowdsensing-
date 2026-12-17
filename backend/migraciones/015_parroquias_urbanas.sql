-- Zonas iniciales: las 6 parroquias urbanas de Loja en lugar de los 9 sectores de la cuadricula (version 6.5).
-- Solo si las zonas siguen siendo las 9 iniciales: si el administrador ya subio sus propias zonas, no se toca nada.
-- Limites simplificados tomados de geoecu (datos-v0.1.0); el archivo esta en docs/datos/parroquias_urbanas_loja.geojson.
-- Son referenciales: el Municipio puede subir su capa oficial en Zonas (mismo nombre = se reemplaza).
DO $$
BEGIN
  IF (SELECT count(*) FROM zonas) = 9 AND (SELECT count(*) FROM zonas WHERE nombre LIKE 'Sector %') = 9 THEN
    DELETE FROM zonas;
    INSERT INTO zonas (nombre, geom)
    SELECT n, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(g), 4326)) FROM (VALUES
    ('El Sagrario', '{"type":"Polygon","coordinates":[[[-79.18754,-3.99012],[-79.18567,-4.00046],[-79.18144,-4.00351],[-79.18267,-4.01106],[-79.1934,-4.01053],[-79.19517,-4.00339],[-79.19887,-4.00011],[-79.20473,-4.00045],[-79.20562,-3.99228],[-79.20344,-3.98873],[-79.18754,-3.99012]]]}'),
    ('San Sebastián', '{"type":"Polygon","coordinates":[[[-79.1934,-4.01053],[-79.19632,-4.01896],[-79.19701,-4.03266],[-79.19395,-4.05185],[-79.19655,-4.0528],[-79.19769,-4.04285],[-79.20085,-4.04074],[-79.20077,-4.02354],[-79.2046,-4.00146],[-79.20473,-4.00045],[-79.19887,-4.00011],[-79.19517,-4.00339],[-79.1934,-4.01053]]]}'),
    ('Sucre', '{"type":"Polygon","coordinates":[[[-79.23751,-4.01924],[-79.24499,-4.01417],[-79.24171,-4.00316],[-79.25048,-3.991],[-79.23785,-3.98315],[-79.23406,-3.98182],[-79.22695,-3.97523],[-79.22598,-3.9701],[-79.21883,-3.97315],[-79.20723,-3.96881],[-79.20227,-3.97601],[-79.20344,-3.98873],[-79.20562,-3.99228],[-79.20473,-4.00045],[-79.2046,-4.00146],[-79.21211,-3.99782],[-79.21591,-4.00105],[-79.21612,-4.00739],[-79.21964,-4.0123],[-79.22897,-4.01921],[-79.23313,-4.01713],[-79.23751,-4.01924]]]}'),
    ('El Valle', '{"type":"Polygon","coordinates":[[[-79.22405,-3.93538],[-79.21505,-3.93492],[-79.21483,-3.94075],[-79.20663,-3.95575],[-79.20001,-3.96188],[-79.1944,-3.96966],[-79.19173,-3.97641],[-79.19177,-3.98557],[-79.18754,-3.99012],[-79.20344,-3.98873],[-79.20227,-3.97601],[-79.20723,-3.96881],[-79.21474,-3.96097],[-79.21943,-3.95346],[-79.21914,-3.9444],[-79.22405,-3.93538]]]}'),
    ('Carigán', '{"type":"Polygon","coordinates":[[[-79.23785,-3.98315],[-79.25348,-3.95021],[-79.23338,-3.93742],[-79.22405,-3.93538],[-79.21914,-3.9444],[-79.21943,-3.95346],[-79.21474,-3.96097],[-79.20723,-3.96881],[-79.21883,-3.97315],[-79.22598,-3.9701],[-79.22695,-3.97523],[-79.23406,-3.98182],[-79.23785,-3.98315]]]}'),
    ('Punzara', '{"type":"Polygon","coordinates":[[[-79.19655,-4.0528],[-79.21822,-4.03231],[-79.23751,-4.01924],[-79.23313,-4.01713],[-79.22897,-4.01921],[-79.21964,-4.0123],[-79.21612,-4.00739],[-79.21591,-4.00105],[-79.21211,-3.99782],[-79.2046,-4.00146],[-79.20077,-4.02354],[-79.20085,-4.04074],[-79.19769,-4.04285],[-79.19655,-4.0528]]]}')
    ) AS p(n, g);
  END IF;
END $$;

-- Un reporte que cae en el borde, fuera de todo poligono por la simplificacion de los limites, va a la zona mas cercana
-- si esta a menos de 300 m. Mas lejos queda sin zona.
CREATE OR REPLACE FUNCTION mcs_zona_de(punto geometry) RETURNS integer AS $$
    SELECT COALESCE(
        (SELECT z.id FROM zonas z WHERE ST_Covers(z.geom, punto) ORDER BY ST_Area(z.geom), z.id LIMIT 1),
        (SELECT z.id FROM zonas z WHERE ST_DWithin(z.geom::geography, punto::geography, 300)
          ORDER BY ST_Distance(z.geom::geography, punto::geography), z.id LIMIT 1))
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION mcs_asignar_zona() RETURNS trigger AS $$
BEGIN
    NEW.zona_id := mcs_zona_de(NEW.ubicacion::geometry);
    RETURN NEW;
END
$$ LANGUAGE plpgsql;

UPDATE reportes SET zona_id = mcs_zona_de(ubicacion::geometry);
