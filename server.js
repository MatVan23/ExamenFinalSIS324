const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'mavillara.db');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Inicializar y abrir la base de datos
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Error al abrir la base de datos SQLite:', err.message);
  } else {
    console.log('Conectado a la base de datos SQLite.');
    initDatabase();
  }
});

// Helper para envolver consultas de sqlite3 en Promesas (Async/Await)
const dbQuery = {
  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve({ id: this.lastID, changes: this.changes });
      });
    });
  },
  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  },
  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  },
  exec(sql) {
    return new Promise((resolve, reject) => {
      db.exec(sql, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
};

// Función para inicializar las tablas a partir del archivo SQL si la BD está vacía
async function initDatabase() {
  try {
    // Comprobar si ya existen datos o tablas
    const checkTable = await dbQuery.get("SELECT name FROM sqlite_master WHERE type='table' AND name='empresa'");
    if (!checkTable) {
      console.log('Inicializando la base de datos con el esquema database.sql...');
      const sqlSchemaPath = path.join(__dirname, 'database.sql');
      if (fs.existsSync(sqlSchemaPath)) {
        const sqlSchema = fs.readFileSync(sqlSchemaPath, 'utf8');
        await dbQuery.exec(sqlSchema);
        console.log('Base de datos inicializada correctamente.');
      } else {
        console.error('Error: No se encontró el archivo database.sql para inicializar la base de datos.');
      }
    } else {
      console.log('La base de datos ya contiene tablas. Saltando inicialización.');
    }
  } catch (error) {
    console.error('Error al inicializar la base de datos:', error.message);
  }
}

// -----------------------------------------------------------------------------
// ENDPOINTS API
// -----------------------------------------------------------------------------

// 1. OBTENER CONFIGURACIÓN DE LA EMPRESA
app.get('/api/empresa', async (req, res) => {
  try {
    const config = await dbQuery.get('SELECT * FROM empresa ORDER BY id DESC LIMIT 1');
    if (!config) {
      return res.status(404).json({ error: 'Configuración de la empresa no encontrada.' });
    }
    res.json(config);
  } catch (error) {
    res.status(500).json({ error: 'Error del servidor al obtener la configuración: ' + error.message });
  }
});

// 2. ACTUALIZAR CONFIGURACIÓN DE LA EMPRESA
app.put('/api/empresa', async (req, res) => {
  const { nombre, nit, direccion, ciudad, contacto, factor_holgura, cupo_nuevo_cliente } = req.body;

  if (!nombre || !nit || !direccion || !ciudad || !contacto || factor_holgura === undefined || cupo_nuevo_cliente === undefined) {
    return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
  }

  try {
    // Intentar actualizar la primera configuración existente, si no, insertar una nueva
    const existing = await dbQuery.get('SELECT id FROM empresa ORDER BY id ASC LIMIT 1');
    if (existing) {
      await dbQuery.run(
        `UPDATE empresa 
         SET nombre = ?, nit = ?, direccion = ?, ciudad = ?, contacto = ?, factor_holgura = ?, cupo_nuevo_cliente = ? 
         WHERE id = ?`,
        [nombre, nit, direccion, ciudad, contacto, parseFloat(factor_holgura), parseFloat(cupo_nuevo_cliente), existing.id]
      );
    } else {
      await dbQuery.run(
        `INSERT INTO empresa (nombre, nit, direccion, ciudad, contacto, factor_holgura, cupo_nuevo_cliente) 
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [nombre, nit, direccion, ciudad, contacto, parseFloat(factor_holgura), parseFloat(cupo_nuevo_cliente)]
      );
    }
    res.json({ message: 'Configuración actualizada exitosamente.' });
  } catch (error) {
    res.status(500).json({ error: 'Error al actualizar la configuración: ' + error.message });
  }
});

// 3. OBTENER LISTA DE TANQUES CON STOCK ACTUAL EN TIEMPO REAL
app.get('/api/tanques', async (req, res) => {
  try {
    // Calcula el stock actual sumando ingresos y restando ventas por cada tanque
    const sql = `
      SELECT 
        t.id,
        t.identificador,
        t.tipo_carburante,
        t.capacidad_maxima,
        t.stock_minimo_seguridad,
        ROUND(
          COALESCE((SELECT SUM(cantidad_litros) FROM ingreso WHERE tanque_id = t.id), 0) -
          COALESCE((SELECT SUM(cantidad_litros) FROM venta WHERE tanque_id = t.id), 0),
          2
        ) AS stock_actual
      FROM tanque t
    `;
    const tanques = await dbQuery.all(sql);
    res.json(tanques);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener los tanques: ' + error.message });
  }
});

// 4. REGISTRAR INGRESO (ABASTECIMIENTO DE TANQUES)
app.post('/api/ingresos', async (req, res) => {
  const { tanque_id, cantidad_litros, nro_factura_remision, fecha_hora } = req.body;

  if (!tanque_id || !cantidad_litros || !nro_factura_remision) {
    return res.status(400).json({ error: 'Tanque, cantidad de litros y nro. de factura/remisión son obligatorios.' });
  }

  const litros = parseFloat(cantidad_litros);
  if (litros <= 0) {
    return res.status(400).json({ error: 'La cantidad de litros ingresada debe ser mayor a cero.' });
  }

  try {
    // Validar existencia del tanque y capacidad máxima
    const sqlTanque = `
      SELECT 
        t.identificador, 
        t.capacidad_maxima,
        ROUND(
          COALESCE((SELECT SUM(cantidad_litros) FROM ingreso WHERE tanque_id = t.id), 0) -
          COALESCE((SELECT SUM(cantidad_litros) FROM venta WHERE tanque_id = t.id), 0),
          2
        ) AS stock_actual
      FROM tanque t 
      WHERE t.id = ?
    `;
    const checkTanque = await dbQuery.get(sqlTanque, [tanque_id]);
    
    if (!checkTanque) {
      return res.status(404).json({ error: 'El tanque seleccionado no existe.' });
    }

    if (checkTanque.stock_actual + litros > checkTanque.capacidad_maxima) {
      return res.status(400).json({ 
        error: `El ingreso de ${litros}L excede la capacidad máxima del tanque (${checkTanque.capacidad_maxima}L). Stock actual: ${checkTanque.stock_actual}L.` 
      });
    }

    // Usar la fecha/hora proporcionada o la actual del servidor
    const fecha = fecha_hora ? new Date(fecha_hora).toISOString() : new Date().toISOString();

    const result = await dbQuery.run(
      'INSERT INTO ingreso (tanque_id, cantidad_litros, nro_factura_remision, fecha_hora) VALUES (?, ?, ?, ?)',
      [tanque_id, litros, nro_factura_remision, fecha]
    );

    res.status(201).json({
      message: 'Ingreso registrado correctamente.',
      id: result.id,
      tanque: checkTanque.identificador,
      nuevo_stock: checkTanque.stock_actual + litros
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al registrar el ingreso: ' + error.message });
  }
});

// Helper para calcular cupo del cliente
async function calcularCupoCliente(cliente, empresaConfig) {
  // 1. Obtener el total de litros comprados en los últimos 28 días (4 semanas)
  // sqlite: datetime('now', '-28 days')
  const sqlHistorial = `
    SELECT COALESCE(SUM(cantidad_litros), 0) AS total_litros 
    FROM venta 
    WHERE cliente_id = ? 
      AND fecha_hora >= datetime('now', '-28 days')
  `;
  const result = await dbQuery.get(sqlHistorial, [cliente.id]);
  const totalLitros = result.total_litros;

  let promedioSemanal = 0;
  let limiteSemanal = 0;
  let esNuevo = false;

  if (totalLitros === 0) {
    // Cliente nuevo o sin historial
    esNuevo = true;
    promedioSemanal = 0;
    limiteSemanal = parseFloat(empresaConfig.cupo_nuevo_cliente);
  } else {
    // Evaluar en 4 semanas
    promedioSemanal = totalLitros / 4;
    limiteSemanal = promedioSemanal * (1 + parseFloat(empresaConfig.factor_holgura));
  }

  // Redondear a 2 decimales para evitar problemas de coma flotante
  promedioSemanal = Math.round(promedioSemanal * 100) / 100;
  limiteSemanal = Math.round(limiteSemanal * 100) / 100;

  return {
    promedioSemanal,
    limiteSemanal,
    esNuevo,
    totalLitrosEn28Dias: totalLitros
  };
}

// 5. BUSCAR O REGISTRAR AUTOMÁTICAMENTE CLIENTE POR PLACA
app.get('/api/clientes/buscar', async (req, res) => {
  const { placa } = req.query;

  if (!placa) {
    return res.status(400).json({ error: 'El parámetro placa es obligatorio.' });
  }

  // Normalizar la placa a mayúsculas y quitar espacios sobrantes
  const placaNormalizada = placa.trim().toUpperCase();

  try {
    const empresaConfig = await dbQuery.get('SELECT * FROM empresa ORDER BY id DESC LIMIT 1');
    if (!empresaConfig) {
      return res.status(500).json({ error: 'Configuración de la empresa no definida.' });
    }

    // Buscar cliente por placa
    let cliente = await dbQuery.get('SELECT * FROM cliente WHERE UPPER(placa) = ?', [placaNormalizada]);

    // Si no existe, se registra automáticamente
    if (!cliente) {
      console.log(`Cliente con placa ${placaNormalizada} no registrado. Guardando automáticamente...`);
      const result = await dbQuery.run(
        `INSERT INTO cliente (cedula_nit, nombre_razon_social, placa, tipo_cliente, estado) 
         VALUES (?, ?, ?, ?, ?)`,
        ['S/N', `Cliente Placa ${placaNormalizada}`, placaNormalizada, 'Particular', 'Activo']
      );
      cliente = {
        id: result.id,
        cedula_nit: 'S/N',
        nombre_razon_social: `Cliente Placa ${placaNormalizada}`,
        placa: placaNormalizada,
        tipo_cliente: 'Particular',
        estado: 'Activo'
      };
    }

    // Calcular el cupo dinámico
    const cupoData = await calcularCupoCliente(cliente, empresaConfig);

    res.json({
      cliente,
      cupo: cupoData
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al buscar/registrar cliente: ' + error.message });
  }
});

// 6. OBTENER LISTADO DE CLIENTES
app.get('/api/clientes', async (req, res) => {
  try {
    const clientes = await dbQuery.all('SELECT * FROM cliente ORDER BY nombre_razon_social ASC');
    res.json(clientes);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener los clientes: ' + error.message });
  }
});

// 7. REGISTRAR UNA NUEVA VENTA (SALIDA CONTROLADA)
app.post('/api/ventas', async (req, res) => {
  const { cliente_id, tanque_id, cantidad_litros } = req.body;

  if (!cliente_id || !tanque_id || !cantidad_litros) {
    return res.status(400).json({ error: 'Cliente, tanque y cantidad de litros son obligatorios.' });
  }

  const litros = parseFloat(cantidad_litros);
  if (litros <= 0) {
    return res.status(400).json({ error: 'La cantidad a vender debe ser mayor a cero.' });
  }

  try {
    const empresaConfig = await dbQuery.get('SELECT * FROM empresa ORDER BY id DESC LIMIT 1');
    if (!empresaConfig) {
      return res.status(500).json({ error: 'Configuración de la empresa no definida.' });
    }

    // 1. Validar Cliente
    const cliente = await dbQuery.get('SELECT * FROM cliente WHERE id = ?', [cliente_id]);
    if (!cliente) {
      return res.status(404).json({ error: 'El cliente no existe.' });
    }

    if (cliente.estado === 'Suspendido') {
      return res.status(403).json({ error: 'Operación denegada. El cliente se encuentra Suspendido.' });
    }

    // 2. Validar Tanque y Stock
    const sqlTanque = `
      SELECT 
        t.id,
        t.identificador,
        t.tipo_carburante,
        ROUND(
          COALESCE((SELECT SUM(cantidad_litros) FROM ingreso WHERE tanque_id = t.id), 0) -
          COALESCE((SELECT SUM(cantidad_litros) FROM venta WHERE tanque_id = t.id), 0),
          2
        ) AS stock_actual
      FROM tanque t 
      WHERE t.id = ?
    `;
    const tanque = await dbQuery.get(sqlTanque, [tanque_id]);
    if (!tanque) {
      return res.status(404).json({ error: 'El tanque no existe.' });
    }

    if (tanque.stock_actual < litros) {
      return res.status(400).json({ 
        error: `Inventario insuficiente. Stock actual en ${tanque.identificador}: ${tanque.stock_actual}L. Cantidad solicitada: ${litros}L.` 
      });
    }

    // 3. Validar Regla de Negocio: Cupo Dinámico
    const cupoData = await calcularCupoCliente(cliente, empresaConfig);
    
    // Si la cantidad solicitada excede el límite permitido
    if (litros > cupoData.limiteSemanal) {
      return res.status(400).json({
        error: `Límite semanal excedido. El límite permitido para este cliente es de ${cupoData.limiteSemanal}L. Intentó comprar ${litros}L.`
      });
    }

    // 4. Registrar la venta
    const result = await dbQuery.run(
      `INSERT INTO venta (cliente_id, tanque_id, cantidad_litros, promedio_semanal, limite_aplicado, fecha_hora) 
       VALUES (?, ?, ?, ?, ?, DATETIME('now'))`,
      [cliente.id, tanque.id, litros, cupoData.promedioSemanal, cupoData.limiteSemanal]
    );

    // Calcular el nuevo stock del tanque tras la venta
    const nuevoStock = Math.round((tanque.stock_actual - litros) * 100) / 100;

    res.status(201).json({
      message: 'Venta registrada con éxito.',
      id: result.id,
      comprobante: {
        nro_venta: result.id,
        estacion: empresaConfig.nombre,
        nit_empresa: empresaConfig.nit,
        direccion: empresaConfig.direccion,
        cliente: cliente.nombre_razon_social,
        placa: cliente.placa,
        carburante: tanque.tipo_carburante,
        tanque: tanque.identificador,
        cantidad_litros: litros,
        promedio_semanal: cupoData.promedioSemanal,
        limite_semanal: cupoData.limiteSemanal,
        nuevo_stock_tanque: nuevoStock,
        fecha_hora: new Date().toLocaleString()
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al registrar la venta: ' + error.message });
  }
});

// 8. OBTENER HISTORIAL DE VENTAS RECIENTES
app.get('/api/ventas', async (req, res) => {
  try {
    const sql = `
      SELECT 
        v.id,
        c.placa,
        c.nombre_razon_social AS cliente_nombre,
        t.identificador AS tanque_nombre,
        t.tipo_carburante,
        v.cantidad_litros,
        v.promedio_semanal,
        v.limite_aplicado,
        v.fecha_hora
      FROM venta v
      JOIN cliente c ON v.cliente_id = c.id
      JOIN tanque t ON v.tanque_id = t.id
      ORDER BY v.fecha_hora DESC
      LIMIT 50
    `;
    const ventas = await dbQuery.all(sql);
    res.json(ventas);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener el historial de ventas: ' + error.message });
  }
});

// 9. OBTENER HISTORIAL DE INGRESOS RECIENTES
app.get('/api/ingresos', async (req, res) => {
  try {
    const sql = `
      SELECT 
        i.id,
        t.identificador AS tanque_nombre,
        t.tipo_carburante,
        i.cantidad_litros,
        i.nro_factura_remision,
        i.fecha_hora
      FROM ingreso i
      JOIN tanque t ON i.tanque_id = t.id
      ORDER BY i.fecha_hora DESC
      LIMIT 50
    `;
    const ingresos = await dbQuery.all(sql);
    res.json(ingresos);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener el historial de ingresos: ' + error.message });
  }
});

// Servir la app frontend (SPA) para cualquier ruta no capturada por la API
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Iniciar Servidor
app.listen(PORT, () => {
  console.log(`Servidor de MaVillAra Petrol corriendo en http://localhost:${PORT}`);
});
