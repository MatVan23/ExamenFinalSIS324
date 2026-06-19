// Estado Global de la App en el Cliente
const state = {
    empresa: null,
    tanques: [],
    clienteActual: null,
    cupoActual: null,
    debounceTimeout: null
};

// -----------------------------------------------------------------------------
// INICIALIZACIÓN
// -----------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

async function initApp() {
    setupNavigation();
    setupSegmentedControl();
    setupEventListeners();
    
    // Cargar datos iniciales
    await loadEmpresaConfig();
    await loadTanques();
    await loadHistoriales();
}

// -----------------------------------------------------------------------------
// NAVEGACIÓN Y TABS
// -----------------------------------------------------------------------------
function setupNavigation() {
    const tabItems = document.querySelectorAll('.tab-item');
    const views = document.querySelectorAll('.app-view');

    tabItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetViewId = item.getAttribute('data-view');
            
            // Cambiar clase activa en los botones de navegación
            tabItems.forEach(btn => btn.classList.remove('active'));
            item.classList.add('active');

            // Cambiar vista activa
            views.forEach(view => {
                view.classList.remove('active');
                if (view.id === targetViewId) {
                    view.classList.add('active');
                }
            });

            // Recargar datos específicos al cambiar de vista
            if (targetViewId === 'view-dashboard') {
                loadTanques();
            } else if (targetViewId === 'view-historial') {
                loadHistoriales();
            } else if (targetViewId === 'view-venta') {
                loadTanquesEnSelects();
                resetFormVenta();
            } else if (targetViewId === 'view-abastecer') {
                loadTanquesEnSelects();
            }
        });
    });
}

function setupSegmentedControl() {
    const segmentButtons = document.querySelectorAll('.segment-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    segmentButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTabId = btn.getAttribute('data-target');

            // Activar botón del segmento
            segmentButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Activar contenido
            tabContents.forEach(content => {
                content.classList.remove('active');
                if (content.id === targetTabId) {
                    content.classList.add('active');
                }
            });
        });
    });
}

// -----------------------------------------------------------------------------
// EVENT LISTENERS DE FORMULARIOS Y EVENTOS DINÁMICOS
// -----------------------------------------------------------------------------
function setupEventListeners() {
    // 1. Detección dinámica de placa de vehículo (con debounce)
    const inputPlaca = document.getElementById('venta-placa');
    inputPlaca.addEventListener('input', (e) => {
        const placa = e.target.value.trim().toUpperCase();
        
        // Limpiar el timeout anterior
        clearTimeout(state.debounceTimeout);

        if (placa.length < 3) {
            hideClientePanel();
            return;
        }

        // debounce de 450ms para evitar consultar a la BD por cada tecla
        state.debounceTimeout = setTimeout(() => {
            buscarClientePorPlaca(placa);
        }, 450);
    });

    // 2. Validación dinámica de cantidad a vender (litros) contra el límite
    const inputLitros = document.getElementById('venta-litros');
    inputLitros.addEventListener('input', () => {
        validarCantidadVenta();
    });

    // 3. Botón para ajustar automáticamente al límite permitido
    const btnAjustar = document.getElementById('btn-ajustar-limite');
    btnAjustar.addEventListener('click', () => {
        if (state.cupoActual) {
            inputLitros.value = state.cupoActual.limiteSemanal;
            validarCantidadVenta();
        }
    });

    // 4. Procesar Venta
    const formVenta = document.getElementById('form-nueva-venta');
    formVenta.addEventListener('submit', async (e) => {
        e.preventDefault();
        await procesarVenta();
    });

    // 5. Cerrar Comprobante Modal
    const btnCerrarComp = document.getElementById('btn-cerrar-comprobante');
    btnCerrarComp.addEventListener('click', () => {
        const modal = document.getElementById('modal-comprobante');
        modal.classList.remove('active');
        resetFormVenta();
        loadTanques(); // Refrescar tanques en dashboard
    });

    // 6. Registrar Ingreso
    const formIngreso = document.getElementById('form-nuevo-ingreso');
    formIngreso.addEventListener('submit', async (e) => {
        e.preventDefault();
        await registrarIngreso();
    });

    // 7. Guardar Configuración
    const formConfig = document.getElementById('form-config');
    formConfig.addEventListener('submit', async (e) => {
        e.preventDefault();
        await guardarConfiguracion();
    });
}

// -----------------------------------------------------------------------------
// CARGA DE DATOS DESDE LA API
// -----------------------------------------------------------------------------

// Configuración de la Empresa
async function loadEmpresaConfig() {
    try {
        const res = await fetch('/api/empresa');
        if (!res.ok) throw new Error('No se pudo obtener la configuración de la empresa.');
        
        const data = await res.json();
        state.empresa = data;
        
        // Actualizar datos en cabecera
        document.getElementById('header-station-name').textContent = data.nombre;
        document.getElementById('header-station-info').textContent = `NIT: ${data.nit} | ${data.direccion}, ${data.ciudad}`;
        
        // Actualizar panel de resumen
        document.getElementById('summary-holgura').textContent = `${Math.round(data.factor_holgura * 100)}%`;
        document.getElementById('summary-cupo-nuevo').textContent = `${data.cupo_nuevo_cliente.toFixed(2)} L`;
        document.getElementById('summary-ciudad').textContent = data.ciudad;

        // Rellenar formulario de configuración
        document.getElementById('config-nombre').value = data.nombre;
        document.getElementById('config-nit').value = data.nit;
        document.getElementById('config-contacto').value = data.contacto;
        document.getElementById('config-direccion').value = data.direccion;
        document.getElementById('config-ciudad').value = data.ciudad;
        document.getElementById('config-holgura').value = Math.round(data.factor_holgura * 100);
        document.getElementById('config-cupo-nuevo').value = data.cupo_nuevo_cliente;

    } catch (err) {
        console.error(err);
        alert('Error al cargar configuración: ' + err.message);
    }
}

// Obtener tanques y renderizar en dashboard
async function loadTanques() {
    try {
        const res = await fetch('/api/tanques');
        if (!res.ok) throw new Error('No se pudo obtener la información de los tanques.');
        
        const data = await res.json();
        state.tanques = data;
        renderTanquesDashboard(data);
    } catch (err) {
        console.error(err);
    }
}

// Renderizar las tarjetas de tanques
function renderTanquesDashboard(tanques) {
    const container = document.getElementById('tanques-container');
    container.innerHTML = '';

    tanques.forEach(tanque => {
        const pct = (tanque.stock_actual / tanque.capacidad_maxima) * 100;
        const pctRedondeado = Math.min(100, Math.max(0, Math.round(pct * 100) / 100));
        
        // Determinar estado de alerta
        let statusClass = 'fill-normal';
        let alertBadge = '';
        
        if (tanque.stock_actual <= tanque.stock_minimo_seguridad) {
            statusClass = 'fill-danger';
            alertBadge = `<span class="tanque-alert-badge badge-danger">CRÍTICO: Stock Mínimo</span>`;
        } else if (tanque.stock_actual <= tanque.stock_minimo_seguridad * 1.5) {
            statusClass = 'fill-warning';
            alertBadge = `<span class="tanque-alert-badge badge-warning">Advertencia: Stock Bajo</span>`;
        } else {
            alertBadge = `<span class="tanque-alert-badge badge-success">Operativo</span>`;
        }

        const fuelClass = tanque.tipo_carburante.toLowerCase() === 'gasolina' ? 'fuel-gasolina' : 'fuel-diesel';

        const cardHtml = `
            <div class="card tanque-card">
                <div class="tanque-header">
                    <span class="tanque-id">${tanque.identificador}</span>
                    <span class="tanque-fuel ${fuelClass}">${tanque.tipo_carburante}</span>
                </div>
                <div class="tanque-body">
                    <div class="tanque-level-text">
                        <span class="tanque-litros">${tanque.stock_actual.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L</span>
                        <span class="tanque-cap">de ${tanque.capacidad_maxima.toLocaleString('es-ES')} L (${pctRedondeado}%)</span>
                    </div>
                    <div class="tanque-progress-bar">
                        <div class="tanque-progress-fill ${statusClass}" style="width: ${pctRedondeado}%"></div>
                    </div>
                </div>
                <div>
                    ${alertBadge}
                </div>
            </div>
        `;
        container.insertAdjacentHTML('beforeend', cardHtml);
    });
}

// Cargar tanques en los select de los formularios
function loadTanquesEnSelects() {
    const selects = [document.getElementById('venta-tanque'), document.getElementById('ingreso-tanque')];
    
    selects.forEach(select => {
        if (!select) return;
        const valorSeleccionado = select.value;
        select.innerHTML = '<option value="" disabled selected>Seleccione un tanque...</option>';
        
        state.tanques.forEach(tanque => {
            const opt = document.createElement('option');
            opt.value = tanque.id;
            opt.textContent = `${tanque.identificador} (${tanque.tipo_carburante}) - Stock: ${tanque.stock_actual.toFixed(2)}L`;
            select.appendChild(opt);
        });

        // Restaurar valor anterior si existía
        if (valorSeleccionado) {
            select.value = valorSeleccionado;
        }
    });
}

// -----------------------------------------------------------------------------
// LÓGICA DE CONTROL DE CLIENTE Y VENTAS (PUNTO DE VENTA)
// -----------------------------------------------------------------------------
async function buscarClientePorPlaca(placa) {
    try {
        const res = await fetch(`/api/clientes/buscar?placa=${encodeURIComponent(placa)}`);
        if (!res.ok) throw new Error('Error al consultar el cliente.');

        const data = await res.json();
        
        state.clienteActual = data.cliente;
        state.cupoActual = data.cupo;

        showClientePanel(data.cliente, data.cupo);
    } catch (err) {
        console.error(err);
        hideClientePanel();
    }
}

function showClientePanel(cliente, cupo) {
    const panel = document.getElementById('venta-cliente-info');
    const badgeEstado = document.getElementById('cliente-badge-estado');
    const inputLitros = document.getElementById('venta-litros');
    const btnProcesar = document.getElementById('btn-procesar-venta');

    // Cargar datos
    document.getElementById('cliente-info-nombre').textContent = cliente.nombre_razon_social;
    document.getElementById('cliente-info-tipo').textContent = cliente.tipo_cliente;
    document.getElementById('cliente-info-limite').textContent = `${cupo.limiteSemanal.toFixed(2)} Litros`;
    document.getElementById('cliente-info-promedio').textContent = `${cupo.promedioSemanal.toFixed(2)} Litros (Holgura incl.)`;

    // Cambiar estado visual del badge
    badgeEstado.textContent = cliente.estado;
    badgeEstado.className = 'badge'; // Resetear
    if (cliente.estado === 'Activo') {
        badgeEstado.classList.add('badge-active');
        inputLitros.disabled = false;
        inputLitros.placeholder = "Ingrese cantidad...";
        validarCantidadVenta(); // Lanzar validación inicial con el input vacío
    } else {
        badgeEstado.classList.add('badge-suspended');
        inputLitros.disabled = true;
        inputLitros.value = '';
        inputLitros.placeholder = "CLIENTE SUSPENDIDO";
        btnProcesar.disabled = true;
    }

    panel.classList.remove('hidden');
}

function hideClientePanel() {
    const panel = document.getElementById('venta-cliente-info');
    panel.classList.add('hidden');
    
    const inputLitros = document.getElementById('venta-litros');
    inputLitros.disabled = true;
    inputLitros.value = '';
    
    document.getElementById('btn-procesar-venta').disabled = true;
    document.getElementById('btn-ajustar-limite').classList.add('hidden');
    document.getElementById('venta-alerta-limite').classList.add('hidden');

    state.clienteActual = null;
    state.cupoActual = null;
}

// Validación dinámica en el frontend
function validarCantidadVenta() {
    const inputLitros = document.getElementById('venta-litros');
    const val = parseFloat(inputLitros.value);
    const btnProcesar = document.getElementById('btn-procesar-venta');
    const btnAjustar = document.getElementById('btn-ajustar-limite');
    const alertaLimite = document.getElementById('venta-alerta-limite');

    if (!state.cupoActual || isNaN(val) || val <= 0) {
        btnProcesar.disabled = true;
        btnAjustar.classList.add('hidden');
        alertaLimite.classList.add('hidden');
        inputLitros.style.borderColor = '';
        return;
    }

    const limite = state.cupoActual.limiteSemanal;

    if (val <= limite) {
        // Correcto
        btnProcesar.disabled = false;
        btnAjustar.classList.add('hidden');
        alertaLimite.classList.add('hidden');
        inputLitros.style.borderColor = 'var(--system-green)';
    } else {
        // Excede el límite
        btnProcesar.disabled = true;
        btnAjustar.classList.remove('hidden');
        alertaLimite.textContent = `La cantidad de ${val.toFixed(2)}L supera el límite autorizado para esta semana (${limite.toFixed(2)}L).`;
        alertaLimite.classList.remove('hidden');
        inputLitros.style.borderColor = 'var(--system-red)';
    }
}

// Resetear formulario completo de venta
function resetFormVenta() {
    document.getElementById('form-nueva-venta').reset();
    hideClientePanel();
}

// Registrar venta en Backend
async function procesarVenta() {
    const clienteId = state.clienteActual.id;
    const tanqueId = document.getElementById('venta-tanque').value;
    const cantidadLitros = document.getElementById('venta-litros').value;

    try {
        const res = await fetch('/api/ventas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                cliente_id: parseInt(clienteId),
                tanque_id: parseInt(tanqueId),
                cantidad_litros: parseFloat(cantidadLitros)
            })
        });

        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error || 'No se pudo completar la venta.');
        }

        // Mostrar recibo estilo Apple Pay
        mostrarRecibo(data.comprobante);

    } catch (err) {
        alert('Error al registrar la venta: ' + err.message);
    }
}

// Rellenar y mostrar modal de recibo
function mostrarRecibo(c) {
    document.getElementById('receipt-id').textContent = c.nro_venta;
    document.getElementById('receipt-date').textContent = c.fecha_hora;
    document.getElementById('receipt-client').textContent = c.cliente;
    document.getElementById('receipt-plate').textContent = c.placa;
    document.getElementById('receipt-fuel').textContent = `${c.carburante} (${c.tanque})`;
    document.getElementById('receipt-qty').textContent = `${c.cantidad_litros.toFixed(2)} Litros`;
    document.getElementById('receipt-limit').textContent = `${c.limite_semanal.toFixed(2)} Litros`;
    document.getElementById('receipt-avg').textContent = `${c.promedio_semanal.toFixed(2)} Litros`;
    
    // Datos de cabecera en el recibo
    document.getElementById('receipt-station').textContent = c.estacion;
    document.getElementById('receipt-nit').textContent = `NIT: ${c.nit_empresa}`;
    document.getElementById('receipt-address').textContent = c.direccion;

    // Mostrar modal
    const modal = document.getElementById('modal-comprobante');
    modal.classList.add('active');
}

// -----------------------------------------------------------------------------
// LÓGICA DE REGISTRO DE INGRESO (ABASTECIMIENTO)
// -----------------------------------------------------------------------------
async function registrarIngreso() {
    const tanqueId = document.getElementById('ingreso-tanque').value;
    const cantidadLitros = document.getElementById('ingreso-litros').value;
    const nroFactura = document.getElementById('ingreso-factura').value;
    const fechaHora = document.getElementById('ingreso-fecha').value;

    try {
        const payload = {
            tanque_id: parseInt(tanqueId),
            cantidad_litros: parseFloat(cantidadLitros),
            nro_factura_remision: nroFactura
        };
        
        if (fechaHora) {
            payload.fecha_hora = fechaHora;
        }

        const res = await fetch('/api/ingresos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error || 'No se pudo registrar el ingreso.');
        }

        alert('Abastecimiento registrado correctamente. Stock actualizado.');
        document.getElementById('form-nuevo-ingreso').reset();
        await loadTanques();
        loadTanquesEnSelects();

    } catch (err) {
        alert('Error al registrar abastecimiento: ' + err.message);
    }
}

// -----------------------------------------------------------------------------
// LÓGICA DE CONFIGURACIÓN DE LA EMPRESA
// -----------------------------------------------------------------------------
async function guardarConfiguracion() {
    const nombre = document.getElementById('config-nombre').value;
    const nit = document.getElementById('config-nit').value;
    const contacto = document.getElementById('config-contacto').value;
    const direccion = document.getElementById('config-direccion').value;
    const ciudad = document.getElementById('config-ciudad').value;
    const holgura = parseFloat(document.getElementById('config-holgura').value) / 100;
    const cupoNuevo = parseFloat(document.getElementById('config-cupo-nuevo').value);

    try {
        const res = await fetch('/api/empresa', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre,
                nit,
                contacto,
                direccion,
                ciudad,
                factor_holgura: holgura,
                cupo_nuevo_cliente: cupoNuevo
            })
        });

        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error || 'No se pudo guardar la configuración.');
        }

        alert('Configuración guardada exitosamente.');
        await loadEmpresaConfig();

    } catch (err) {
        alert('Error al guardar la configuración: ' + err.message);
    }
}

// -----------------------------------------------------------------------------
// CARGAR HISTORIALES (TABLA HISTORIAL Y CLIENTES)
// -----------------------------------------------------------------------------
async function loadHistoriales() {
    await Promise.all([
        loadHistorialVentas(),
        loadHistorialIngresos(),
        loadListadoClientes()
    ]);
}

async function loadHistorialVentas() {
    try {
        const res = await fetch('/api/ventas');
        if (!res.ok) throw new Error('No se pudo obtener el historial de ventas.');
        
        const data = await res.json();
        const tbody = document.getElementById('table-ventas-body');
        tbody.innerHTML = '';

        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No hay registros de ventas.</td></tr>';
            return;
        }

        data.forEach(v => {
            const fechaStr = new Date(v.fecha_hora).toLocaleString('es-ES');
            const row = `
                <tr>
                    <td>${fechaStr}</td>
                    <td class="font-bold">${v.placa}</td>
                    <td>${v.cliente_nombre}</td>
                    <td>${v.tipo_carburante}</td>
                    <td class="text-right font-bold color-success">${v.cantidad_litros.toFixed(2)} L</td>
                    <td class="text-right">${v.promedio_semanal.toFixed(2)} L</td>
                    <td class="text-right">${v.limite_aplicado.toFixed(2)} L</td>
                </tr>
            `;
            tbody.insertAdjacentHTML('beforeend', row);
        });
    } catch (err) {
        console.error(err);
    }
}

async function loadHistorialIngresos() {
    try {
        const res = await fetch('/api/ingresos');
        if (!res.ok) throw new Error('No se pudo obtener el historial de ingresos.');
        
        const data = await res.json();
        const tbody = document.getElementById('table-ingresos-body');
        tbody.innerHTML = '';

        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">No hay registros de abastecimientos.</td></tr>';
            return;
        }

        data.forEach(i => {
            const fechaStr = new Date(i.fecha_hora).toLocaleString('es-ES');
            const row = `
                <tr>
                    <td>${fechaStr}</td>
                    <td>${i.tanque_nombre}</td>
                    <td>${i.tipo_carburante}</td>
                    <td>${i.nro_factura_remision}</td>
                    <td class="text-right font-bold color-primary">${i.cantidad_litros.toFixed(2)} L</td>
                </tr>
            `;
            tbody.insertAdjacentHTML('beforeend', row);
        });
    } catch (err) {
        console.error(err);
    }
}

async function loadListadoClientes() {
    try {
        const res = await fetch('/api/clientes');
        if (!res.ok) throw new Error('No se pudo obtener la lista de clientes.');
        
        const data = await res.json();
        const tbody = document.getElementById('table-clientes-body');
        tbody.innerHTML = '';

        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">No hay clientes registrados.</td></tr>';
            return;
        }

        data.forEach(c => {
            const badgeClass = c.estado === 'Activo' ? 'badge-active' : 'badge-suspended';
            const row = `
                <tr>
                    <td class="font-bold">${c.placa}</td>
                    <td>${c.cedula_nit}</td>
                    <td>${c.nombre_razon_social}</td>
                    <td>${c.tipo_cliente}</td>
                    <td><span class="badge ${badgeClass}">${c.estado}</span></td>
                </tr>
            `;
            tbody.insertAdjacentHTML('beforeend', row);
        });
    } catch (err) {
        console.error(err);
    }
}
