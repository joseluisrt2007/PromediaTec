// Aviso claro si planes.js no se subió, está vacío o es una versión incompleta
(function () {
    const falta = typeof PLANES === 'undefined';
    const vacio = !falta && !(PLANES.tec21 && Object.keys(PLANES.tec21.carreras).length);
    if (!falta && !vacio) return;
    document.getElementById('vacio-state').style.display = 'block';
    document.getElementById('vacio-titulo').textContent = falta ? 'No se encontró planes.js' : 'planes.js no tiene datos';
    document.getElementById('vacio-texto').textContent = falta
        ? 'Sube el archivo planes.js a la misma carpeta que index.html y recarga la página.'
        : 'El archivo planes.js está vacío o es una versión vieja. Vuelve a subir el planes.js del zip (pesa cerca de 475 KB).';
    throw new Error(falta ? 'planes.js no está cargado' : 'planes.js sin datos');
})();

// ================== CONFIGURACIÓN ==================
const STORAGE_KEY = 'promediaTecV3';

// ================== ESTADO ==================
let guardado = {};
try { guardado = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (e) { guardado = {}; }
guardado.semestres = guardado.semestres || {};   // { "modelo|carrera|sem": { materias, quitadas } }
guardado.sel = guardado.sel || {};

let sel = { modelo: guardado.sel.modelo || 'tec21', carrera: guardado.sel.carrera || '', semestre: String(guardado.sel.semestre || '1') };
let materias = [];
let quitadas = [];
let modalModo = { accion: 'agregar', id: null };

// ================== REFERENCIAS DOM ==================
const $ = id => document.getElementById(id);
const modal = $('modal-formulario'), form = $('materia-form');
const selModelo = $('sel-modelo'), selCarrera = $('sel-carrera'), selSemestre = $('sel-semestre');
const btnAgregar = $('btn-abrir-modal');
const gridMaterias = $('lista-materias-cards'), listaQuitadas = $('lista-quitadas');
const contenedorResultado = $('contenedor-resultado'), resultadoPrediccion = $('resultado-prediccion');

// ================== UTILIDADES ==================
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round(n * 100) / 100;
const sumaCreditos = arr => r2(arr.reduce((s, m) => s + m.creditos, 0));
const nombreTipo = t => ({ bloque: 'Bloque', optativa: 'Optativa', materia: 'Materia' }[t] || 'Materia');
const etiquetaPeriodo = k => k === 'PI' ? 'Periodo intensivo' : String(k).startsWith('T') ? `Trimestre ${String(k).slice(1)}` : `Semestre ${k}`;
const ordenPeriodo = k => k === 'PI' ? 2000 : String(k).startsWith('T') ? 1000 + Number(String(k).slice(1)) : Number(k);
const claveSem = () => `${sel.modelo}|${sel.carrera}|${sel.semestre}`;

function persistir() {
    guardado.sel = sel;
    guardado.ultimo = guardado.ultimo || {};
    guardado.ultimo[sel.modelo] = { carrera: sel.carrera, semestre: sel.semestre };
    guardado.semestres[claveSem()] = { materias, quitadas };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(guardado));
}

// Devuelve las materias oficiales del plan (o null si no hay datos)
function planActual() {
    return PLANES[sel.modelo]?.carreras[sel.carrera]?.periodos[sel.semestre] || null;
}
function totalesDelPlan() {
    const p = planActual() || [];
    return {
        creditos: r2(p.reduce((s, m) => s + m.cr, 0)),
        bloques: p.filter(m => m.t === 'bloque').length,
        optativas: p.filter(m => m.t === 'optativa').length
    };
}

// ================== SELECTORES ==================
function llenarSelect(el, opciones, valor) {
    el.innerHTML = opciones.map(o => `<option value="${esc(o.v)}">${esc(o.l)}</option>`).join('');
    if (opciones.some(o => String(o.v) === String(valor))) el.value = valor;
}

function carrerasDisponibles() {
    return Object.entries(PLANES[sel.modelo].carreras)
        .map(([k, c]) => ({ v: k, l: `${k} · ${c.nombre}` }))
        .sort((a, b) => a.l.localeCompare(b.l, 'es'));
}
function periodosDisponibles() {
    const c = PLANES[sel.modelo]?.carreras[sel.carrera];
    return c ? Object.keys(c.periodos).sort((a, b) => ordenPeriodo(a) - ordenPeriodo(b)) : [];
}

function llenarSelectores() {
    llenarSelect(selModelo, Object.entries(PLANES).map(([k, m]) => ({ v: k, l: m.nombre })), sel.modelo);
    const carreras = carrerasDisponibles();
    if (!carreras.some(c => c.v === sel.carrera)) sel.carrera = carreras[0]?.v || '';
    llenarSelect(selCarrera, carreras.length ? carreras : [{ v: '', l: 'Aún sin carreras cargadas' }], sel.carrera);
    const pers = periodosDisponibles();
    if (!pers.includes(sel.semestre)) sel.semestre = pers[0] || '1';
    llenarSelect(selSemestre, pers.length ? pers.map(p => ({ v: p, l: etiquetaPeriodo(p) })) : [{ v: '', l: '—' }], sel.semestre);
    $('badge-modelo').textContent = PLANES[sel.modelo].nombre.split(' (')[0];
}

selModelo.addEventListener('change', () => {
    sel.modelo = selModelo.value;
    const u = (guardado.ultimo || {})[sel.modelo] || {};
    sel.carrera = u.carrera || ''; sel.semestre = u.semestre || '1';
    cargarSemestre();
});
selCarrera.addEventListener('change', () => { sel.carrera = selCarrera.value; cargarSemestre(); });
selSemestre.addEventListener('change', () => { sel.semestre = selSemestre.value; cargarSemestre(); });

// ================== CARGA DE SEMESTRE ==================
function cargarSemestre() {
    llenarSelectores();
    contenedorResultado.style.display = 'none';
    resultadoPrediccion.innerHTML = '';

    const previo = guardado.semestres[claveSem()];
    if (previo) {
        materias = previo.materias; quitadas = previo.quitadas;
    } else {
        const plan = planActual() || [];
        materias = plan.map((m, i) => ({
            id: 'p' + i, clave: m.c, nombre: m.n, tipo: m.t, creditos: m.cr,
            calificacion: 0, esPendiente: true, delPlan: true
        }));
        quitadas = [];
    }
    persistir();
    actualizarPantalla();
}

// ================== ACCIONES SOBRE MATERIAS ==================
function quitarMateria(id) {
    const m = materias.find(x => x.id === id);
    if (!m) return;
    materias = materias.filter(x => x.id !== id);
    if (m.delPlan) quitadas.push(m);   // las personalizadas simplemente se descartan
    refrescarTrasCambio();
}

function restaurarMateria(id) {
    const m = quitadas.find(x => x.id === id);
    if (!m) return;
    quitadas = quitadas.filter(x => x.id !== id);
    materias.push(m);
    refrescarTrasCambio();
}

function refrescarTrasCambio() {
    persistir();
    contenedorResultado.style.display = 'none';
    resultadoPrediccion.innerHTML = '';
    actualizarPantalla();
}

function llenarPicker() {
    const c = PLANES[sel.modelo]?.carreras[sel.carrera];
    let html = '<option value="">— Escribir otra materia —</option>';
    if (c) {
        Object.keys(c.periodos).filter(p => p !== sel.semestre)
            .sort((a, b) => ordenPeriodo(a) - ordenPeriodo(b)).forEach(p => {
                const opts = c.periodos[p].map((m, i) => ({ m, i }))
                    .filter(({ m }) => !materias.some(x => x.clave === m.c && x.nombre === m.n));
                if (opts.length) html += `<optgroup label="${etiquetaPeriodo(p)}">` +
                    opts.map(({ m, i }) => `<option value="${p}|${i}">${esc(m.n)} (${m.cr} cr)</option>`).join('') + '</optgroup>';
            });
    }
    $('desde-plan').innerHTML = html;
}
$('desde-plan').addEventListener('change', e => {
    if (!e.target.value) return;
    const [p, i] = e.target.value.split('|');
    const m = PLANES[sel.modelo].carreras[sel.carrera].periodos[p][Number(i)];
    $('nombre').value = m.n; $('tipo').value = m.t; $('creditos').value = m.cr;
});

function abrirModal(accion, id = null) {
    modalModo = { accion, id };
    form.reset();
    llenarPicker();
    if (accion === 'reemplazar') {
        const m = materias.find(x => x.id === id);
        $('modal-titulo').textContent = 'Reemplazar materia';
        $('modal-sub').textContent = `Sustituirás "${m.nombre}" por una materia que no está en tu plan.`;
        $('tipo').value = m.tipo;
        $('creditos').value = m.creditos;
    } else {
        $('modal-titulo').textContent = 'Agregar materia fuera de plan';
        $('modal-sub').textContent = 'Adelanta una materia de tu plan o agrega una que estés cursando por fuera.';
        $('tipo').value = 'materia';
        $('creditos').value = 3;
    }
    modal.style.display = 'flex';
    $('nombre').focus();
}
const cerrarModal = () => { modal.style.display = 'none'; form.reset(); };

btnAgregar.addEventListener('click', () => abrirModal('agregar'));
$('btn-cerrar-modal').addEventListener('click', cerrarModal);

form.addEventListener('submit', e => {
    e.preventDefault();
    const nombre = $('nombre').value.trim();
    const tipo = $('tipo').value;
    const creditos = r2(parseFloat($('creditos').value));
    if (!(creditos > 0)) return alert('Indica los créditos de la materia (mayor a 0).');
    const nueva = { id: 'c' + Date.now(), nombre, tipo, creditos, calificacion: 0, esPendiente: true, delPlan: false };
    const elegido = $('desde-plan').value;
    if (elegido) {
        const [p, i] = elegido.split('|');
        const orig = PLANES[sel.modelo].carreras[sel.carrera].periodos[p][Number(i)];
        if (orig.n === nombre) { nueva.clave = orig.c; nueva.origen = etiquetaPeriodo(p); }
    }

    if (modalModo.accion === 'reemplazar') {
        const idx = materias.findIndex(m => m.id === modalModo.id);
        const original = materias[idx];
        nueva.reemplazaA = original.delPlan ? original.nombre : original.reemplazaA;
        materias[idx] = nueva;
        if (original.delPlan) quitadas.push(original);
    } else {
        materias.push(nueva);
    }
    cerrarModal();
    refrescarTrasCambio();
});

$('btn-resetear').addEventListener('click', () => {
    if (!confirm('¿Restablecer este semestre? Se perderán tus calificaciones y cambios y volverá el plan original.')) return;
    delete guardado.semestres[claveSem()];
    cargarSemestre();
});

// Delegación de eventos para tarjetas y lista de quitadas
gridMaterias.addEventListener('click', e => {
    const id = e.target.dataset.id;
    if (e.target.matches('.btn-delete-materia')) quitarMateria(id);
    if (e.target.matches('.btn-reemplazar-materia')) abrirModal('reemplazar', id);
});
listaQuitadas.addEventListener('click', e => {
    if (e.target.matches('.btn-restaurar')) restaurarMateria(e.target.dataset.id);
});
gridMaterias.addEventListener('input', e => {
    const id = e.target.dataset.id;
    if (e.target.matches('.slider-calif')) sincronizarValores(id, e.target.value);
    if (e.target.matches('.input-calif')) sincronizarValores(id, Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)));
});
gridMaterias.addEventListener('change', e => {
    if (!e.target.matches('.chk-pendiente')) return;
    const m = materias.find(x => x.id === e.target.dataset.id);
    if (m) { m.esPendiente = e.target.checked; persistir(); }
});

// ================== RENDER ==================
function actualizarPantalla() {
    const plan = planActual();
    const tp = totalesDelPlan();
    const carreraNombre = PLANES[sel.modelo]?.carreras[sel.carrera]?.nombre || '';
    $('titulo-semestre').textContent = carreraNombre ? `${carreraNombre} · ${etiquetaPeriodo(sel.semestre)}` : 'Materias del Semestre';

    // Totales
    const tot = {
        creditos: sumaCreditos(materias),
        bloques: materias.filter(m => m.tipo === 'bloque').length,
        optativas: materias.filter(m => m.tipo === 'optativa').length
    };
    $('total-creditos').textContent = tot.creditos;
    $('total-plan').textContent = tp.creditos;
    $('count-bloque').textContent = tot.bloques;
    $('plan-bloque').textContent = tp.bloques;
    $('count-optativa').textContent = tot.optativas;
    $('plan-optativa').textContent = tp.optativas;
    $('barra-fill').style.width = `${tp.creditos ? Math.min(100, (tot.creditos / tp.creditos) * 100) : 0}%`;
    $('count-materias-badge').textContent = `${materias.length} materia${materias.length !== 1 ? 's' : ''}`;

    btnAgregar.disabled = !plan;
    const dif = r2(tot.creditos - tp.creditos);
    const nota = $('nota-creditos');
    nota.textContent = !plan ? '' : dif > 0 ? `${dif} crédito${dif !== 1 ? 's' : ''} más que tu plan` : dif < 0 ? `${-dif} crédito${dif !== -1 ? 's' : ''} menos que tu plan` : 'Igual a tu plan';
    nota.className = 'nota-creditos' + (dif > 0 ? ' sobre' : '');

    // Estados vacíos
    const hayDatos = !!plan;
    $('vacio-state').style.display = materias.length === 0 ? 'block' : 'none';
    if (!hayDatos) {
        $('vacio-titulo').textContent = 'Plan aún no cargado';
        $('vacio-texto').textContent = sel.modelo === 'tec26' ? 'El plan Tec 26 aún no está cargado. Por ahora usa el modelo Tec 21.' : 'Todavía no hay materias registradas para esta combinación.';
    } else {
        $('vacio-titulo').textContent = 'Quitaste todas las materias';
        $('vacio-texto').textContent = 'Restaura alguna desde la lista de abajo o restablece el semestre.';
    }
    $('workspace-materias').style.display = materias.length ? 'block' : 'none';
    $('panel-calculo').style.display = materias.length ? 'block' : 'none';
    $('panel-predicciones').style.display = materias.length ? 'block' : 'none';

    // Tarjetas
    gridMaterias.innerHTML = materias.map(m => `
        <div class="materia-card">
            <div class="materia-header">
                <div class="materia-titulo">${esc(m.nombre)}${m.delPlan ? '' : `<span class="tag-custom">${m.origen ? 'De ' + esc(m.origen.toLowerCase()) : 'Fuera de plan'}</span>`}</div>
                ${m.reemplazaA ? `<div class="materia-origen">Reemplaza a: ${esc(m.reemplazaA)}</div>` : ''}
                <span class="materia-badge">${nombreTipo(m.tipo)} &bull; ${m.creditos} u.c.${m.clave ? ' &bull; ' + esc(m.clave) : ''}</span>
            </div>
            <div class="materia-control">
                <div class="slider-container">
                    <input type="range" min="0" max="100" step="1" value="${m.calificacion}" class="slider-calif" data-id="${m.id}">
                    <input type="number" min="0" max="100" value="${m.calificacion}" class="input-calif" data-id="${m.id}">
                </div>
                <label class="chk-pendiente-label">
                    <input type="checkbox" class="chk-pendiente" data-id="${m.id}" ${m.esPendiente ? 'checked' : ''}>
                    Considerar como "Pendiente"
                </label>
            </div>
            <div class="materia-acciones">
                <button class="btn-reemplazar-materia" data-id="${m.id}">Reemplazar</button>
                <button class="btn-delete-materia" data-id="${m.id}">Quitar</button>
            </div>
        </div>`).join('');

    // Quitadas
    $('seccion-quitadas').style.display = quitadas.length ? 'block' : 'none';
    listaQuitadas.innerHTML = quitadas.map(m => `
        <div class="item-quitada">
            <span>${esc(m.nombre)} &bull; ${nombreTipo(m.tipo)} &bull; ${m.creditos} u.c.</span>
            <button class="btn-restaurar" data-id="${m.id}">Restaurar</button>
        </div>`).join('');
}

// ================== PROMEDIO Y PREDICCIÓN ==================
function sincronizarValores(id, valor) {
    const m = materias.find(x => x.id === id);
    if (m) { m.calificacion = parseFloat(valor); persistir(); }
    document.querySelectorAll(`.slider-calif[data-id="${id}"], .input-calif[data-id="${id}"]`).forEach(el => {
        if (document.activeElement !== el) el.value = valor;
    });
    if (contenedorResultado.style.display === 'block') calcularPromedio();
}

function calcularPromedio() {
    const total = sumaCreditos(materias);
    const suma = materias.reduce((s, m) => s + m.calificacion * m.creditos, 0);
    $('promedio-final').textContent = total ? (suma / total).toFixed(2) : '0.00';
}
$('btn-calcular').addEventListener('click', () => { calcularPromedio(); contenedorResultado.style.display = 'block'; });

$('btn-predecir').addEventListener('click', () => {
    const meta = parseFloat($('meta-promedio').value);
    if (isNaN(meta) || meta < 0 || meta > 100) {
        resultadoPrediccion.innerHTML = `<span class="alerta-prediccion">Ingresa una meta válida entre 0 y 100.</span>`;
        return;
    }
    const totalCreditos = sumaCreditos(materias);
    const fijas = materias.filter(m => !m.esPendiente);
    const pendientes = materias.filter(m => m.esPendiente);
    if (!pendientes.length) {
        resultadoPrediccion.innerHTML = `<span class="alerta-prediccion">No tienes materias marcadas como "Pendiente".</span>`;
        return;
    }
    const asegurados = fijas.reduce((s, m) => s + m.calificacion * m.creditos, 0);
    const credPend = sumaCreditos(pendientes);
    const nota = (meta * totalCreditos - asegurados) / credPend;

    if (nota > 100) {
        resultadoPrediccion.innerHTML = `<span class="alerta-prediccion">Matemáticamente imposible. Necesitarías un promedio de <strong>${nota.toFixed(1)}</strong> en tus materias pendientes para alcanzar la meta de ${meta}.</span>`;
    } else if (nota < 70) {
        resultadoPrediccion.innerHTML = `<div class="exito-prediccion" style="margin-bottom:6px;">Escenario muy favorable</div>Solo necesitas <strong>aprobar</strong> tus ${pendientes.length} materias pendientes con la calificación mínima reglamentaria (<strong>70</strong>) para superar tu meta de ${meta}.`;
    } else {
        resultadoPrediccion.innerHTML = `<div class="exito-prediccion" style="margin-bottom:6px;">Escenario alcanzable</div>Para promediar <strong>${meta}</strong>, necesitas obtener al menos <strong style="font-size:15px;">${nota.toFixed(1)}</strong> en promedio en tus materias pendientes.`;
    }
});

// ================== INICIO ==================
cargarSemestre();
