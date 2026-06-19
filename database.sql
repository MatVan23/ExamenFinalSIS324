-- Script SQL de Creación de Base de Datos
-- Compatible con SQLite (para la app local) y phpMyAdmin (MySQL/MariaDB)

-- 1. Tabla de Configuración de la Empresa
CREATE TABLE IF NOT EXISTS empresa (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre VARCHAR(100) NOT NULL,
    nit VARCHAR(50) NOT NULL,
    direccion VARCHAR(150) NOT NULL,
    ciudad VARCHAR(100) NOT NULL,
    contacto VARCHAR(50) NOT NULL,
    factor_holgura REAL NOT NULL DEFAULT 0.10, -- 10% de holgura por defecto
    cupo_nuevo_cliente REAL NOT NULL DEFAULT 50.0 -- 50 Litros para clientes nuevos
);

-- 2. Tabla de Tanques de Depósito
CREATE TABLE IF NOT EXISTS tanque (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    identificador VARCHAR(50) NOT NULL UNIQUE,
    tipo_carburante VARCHAR(50) NOT NULL, -- 'Gasolina' o 'Diésel'
    capacidad_maxima REAL NOT NULL,
    stock_minimo_seguridad REAL NOT NULL
);

-- 3. Tabla de Clientes
CREATE TABLE IF NOT EXISTS cliente (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cedula_nit VARCHAR(50) NOT NULL,
    nombre_razon_social VARCHAR(150) NOT NULL,
    placa VARCHAR(20) NOT NULL UNIQUE,
    tipo_cliente VARCHAR(50) NOT NULL, -- 'Particular', 'Transporte Público', 'Empresa'
    estado VARCHAR(20) NOT NULL DEFAULT 'Activo' -- 'Activo' o 'Suspendido'
);

-- 4. Tabla de Ingresos (Abastecimiento de Tanques)
CREATE TABLE IF NOT EXISTS ingreso (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tanque_id INTEGER NOT NULL,
    cantidad_litros REAL NOT NULL,
    nro_factura_remision VARCHAR(50) NOT NULL,
    fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tanque_id) REFERENCES tanque(id) ON DELETE CASCADE
);

-- 5. Tabla de Ventas (Salidas Controladas)
CREATE TABLE IF NOT EXISTS venta (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente_id INTEGER NOT NULL,
    tanque_id INTEGER NOT NULL,
    cantidad_litros REAL NOT NULL,
    promedio_semanal REAL NOT NULL,
    limite_aplicado REAL NOT NULL,
    fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (cliente_id) REFERENCES cliente(id) ON DELETE CASCADE,
    FOREIGN KEY (tanque_id) REFERENCES tanque(id) ON DELETE CASCADE
);

-- INSERCIÓN DE DATOS INICIALES (SEMILLA / SEED DATA)

-- Registrar Empresa por Defecto
INSERT INTO empresa (nombre, nit, direccion, ciudad, contacto, factor_holgura, cupo_nuevo_cliente)
VALUES ('MaVillAra Petrol', '1029384756', 'Av. Las Américas No. 456', 'Santa Cruz', '+591 76543210', 0.10, 50.0);

-- Registrar Tanques de Depósito
INSERT INTO tanque (identificador, tipo_carburante, capacidad_maxima, stock_minimo_seguridad)
VALUES 
('Tanque T-01 (Gasolina)', 'Gasolina', 20000.0, 3000.0),
('Tanque T-02 (Diésel)', 'Diésel', 25000.0, 4000.0);

-- Registrar Clientes de Prueba
INSERT INTO cliente (cedula_nit, nombre_razon_social, placa, tipo_cliente, estado)
VALUES
('1234567', 'Juan Pérez', '123-ABC', 'Particular', 'Activo'),
('7654321', 'Transportes Integrados S.A.', '987-XYZ', 'Empresa', 'Activo'),
('5555555', 'Pedro Almonte', '456-DEF', 'Transporte Público', 'Suspendido');

-- Registrar Abastecimientos Iniciales (Ingresos)
-- Estos ingresos establecen el stock inicial de los tanques
INSERT INTO ingreso (tanque_id, cantidad_litros, nro_factura_remision, fecha_hora)
VALUES
(1, 15000.0, 'FAC-0001', DATETIME('now', '-5 days')),
(2, 18000.0, 'FAC-0002', DATETIME('now', '-5 days'));

-- Registrar Historial de Ventas para Clientes para simular un promedio real
-- Cliente '123-ABC' (Juan Pérez) - Consumo promedio de 40 Litros semanales en las últimas 4 semanas
INSERT INTO venta (cliente_id, tanque_id, cantidad_litros, promedio_semanal, limite_aplicado, fecha_hora)
VALUES
(1, 1, 40.0, 40.0, 44.0, DATETIME('now', '-25 days')),
(1, 1, 40.0, 40.0, 44.0, DATETIME('now', '-18 days')),
(1, 1, 40.0, 40.0, 44.0, DATETIME('now', '-11 days')),
(1, 1, 40.0, 40.0, 44.0, DATETIME('now', '-4 days'));

-- Cliente '987-XYZ' (Transportes Integrados S.A.) - Consumo promedio de 200 Litros semanales en las últimas 4 semanas
INSERT INTO venta (cliente_id, tanque_id, cantidad_litros, promedio_semanal, limite_aplicado, fecha_hora)
VALUES
(2, 2, 200.0, 200.0, 220.0, DATETIME('now', '-26 days')),
(2, 2, 200.0, 200.0, 220.0, DATETIME('now', '-19 days')),
(2, 2, 200.0, 200.0, 220.0, DATETIME('now', '-12 days')),
(2, 2, 200.0, 200.0, 220.0, DATETIME('now', '-5 days'));
