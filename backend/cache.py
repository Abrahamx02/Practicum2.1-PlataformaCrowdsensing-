"""Cache y contadores compartidos. Con REDIS_URL se guardan en Redis (sirve para varios servidores detras de un balanceador);
sin el, en la memoria de este servidor (suficiente para un solo servidor, como el plan gratuito de Render).
"""
import json
import logging
import threading
import time
from collections import deque

from backend.config import REDIS_URL

registro = logging.getLogger("mcs")
_redis = None
if REDIS_URL:
    try:
        import redis

        _redis = redis.Redis.from_url(REDIS_URL, socket_timeout=2, socket_connect_timeout=2, decode_responses=True)
    except Exception as error:          # sin la libreria o con una direccion mala: se sigue en memoria
        registro.warning("Redis no disponible (%s): se usa la memoria del servidor", type(error).__name__)
        _redis = None


def usa_redis():
    return _redis is not None


# ---------- cache con vencimiento ----------
_candado = threading.Lock()
_memoria = {}            # clave -> (vence, valor)


def leer(clave):
    if _redis is not None:
        try:
            texto = _redis.get("mcs:c:" + clave)
            return json.loads(texto) if texto else None
        except Exception:
            return None
    with _candado:
        dato = _memoria.get(clave)
        if dato and dato[0] > time.monotonic():
            return dato[1]
        _memoria.pop(clave, None)
    return None


def guardar(clave, valor, segundos):
    if _redis is not None:
        try:
            _redis.setex("mcs:c:" + clave, int(segundos), json.dumps(valor, default=str))
        except Exception:
            pass
        return
    with _candado:
        if len(_memoria) > 2000:                       # que no crezca sin limite
            ahora = time.monotonic()
            for k in [k for k, (v, _) in _memoria.items() if v <= ahora] or list(_memoria)[:500]:
                _memoria.pop(k, None)
        _memoria[clave] = (time.monotonic() + segundos, valor)


def olvidar(prefijo):
    """Borra todas las claves que empiezan con el prefijo (por ejemplo al cambiar las zonas o decidir un reporte)"""
    if _redis is not None:
        try:
            for clave in _redis.scan_iter("mcs:c:" + prefijo + "*", count=200):
                _redis.delete(clave)
        except Exception:
            pass
        return
    with _candado:
        for clave in [c for c in _memoria if c.startswith(prefijo)]:
            _memoria.pop(clave, None)


# ---------- limitador de pedidos ----------
class Limitador:
    """Maximo pedidos cada 'segundos' por clave (normalmente la IP). En Redis usa una ventana fija; en memoria, una deslizante."""

    def __init__(self, nombre, maximo, segundos):
        self.nombre, self.maximo, self.segundos = nombre, maximo, segundos
        self.registros = {}
        self._candado = threading.Lock()

    def _clave_redis(self, clave):
        return "mcs:l:" + self.nombre + ":" + clave + ":" + str(int(time.time() // self.segundos))

    def permitir(self, clave):
        """Devuelve True si todavia puede hacer un pedido y lo anota."""
        if _redis is not None:
            try:
                k = self._clave_redis(clave)
                n = _redis.incr(k)
                if n == 1:
                    _redis.expire(k, self.segundos + 1)
                return n <= self.maximo
            except Exception:
                pass                                   # si Redis falla, se sigue en memoria
        with self._candado:
            ahora = time.monotonic()
            lista = self.registros.get(clave)
            if lista is None:
                lista = self.registros[clave] = deque()
            while lista and ahora - lista[0] >= self.segundos:
                lista.popleft()
            if len(lista) >= self.maximo:
                return False
            lista.append(ahora)
            if len(self.registros) > 10000:
                self.registros = {k: v for k, v in self.registros.items() if v and ahora - v[-1] < self.segundos}
            return True

    def hay_cupo(self, clave):
        if _redis is not None:
            try:
                return int(_redis.get(self._clave_redis(clave)) or 0) < self.maximo
            except Exception:
                pass
        with self._candado:
            ahora = time.monotonic()
            return sum(1 for t in self.registros.get(clave, ()) if ahora - t < self.segundos) < self.maximo

    def anotar(self, clave):
        if _redis is not None:
            try:
                k = self._clave_redis(clave)
                if _redis.incr(k) == 1:
                    _redis.expire(k, self.segundos + 1)
                return
            except Exception:
                pass
        with self._candado:
            self.registros.setdefault(clave, deque()).append(time.monotonic())

    def reiniciar(self):
        with self._candado:
            self.registros = {}
