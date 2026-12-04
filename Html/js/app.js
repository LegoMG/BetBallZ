function leerLocal(clave) {
  try { return localStorage.getItem(clave); } catch (e) { return null; }
}
function guardarLocal(clave, valor) {
  try { localStorage.setItem(clave, valor); } catch (e) { /* se ignora */ }
}
function borrarLocal(clave) {
  try { localStorage.removeItem(clave); } catch (e) { /* se ignora */ }
}
// Así la búsqueda no distingue mayúsculas ni tildes.
function normalizar(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

function formatoCLP(numero) {
  return '$' + Number(numero || 0).toLocaleString('es-CL');
}

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function leerRespuesta(respuesta) {
  const datos = await respuesta.json().catch(() => ({
    mensaje: 'El servidor no devolvió una respuesta JSON válida.'
  }));
  if (!respuesta.ok) throw new Error(datos.mensaje || 'Error HTTP ' + respuesta.status);
  return datos;
}

async function llamarApi(url, opciones = {}) {
  const sesion = Alpine.store('sesion');
  const headers = { 'Content-Type': 'application/json', ...(opciones.headers || {}) };
  if (sesion.token) headers.Authorization = 'Bearer ' + sesion.token;

  const respuesta = await fetch(url, { ...opciones, headers });
  const datos = await respuesta.json().catch(() => ({
    mensaje: 'El servidor no devolvió una respuesta válida.'
  }));

  if (respuesta.status === 401 && sesion.token) {
    sesion.cerrar();
    throw new Error('Tu sesión venció. Inicia sesión de nuevo.');
  }
  if (!respuesta.ok) throw new Error(datos.mensaje || 'Error HTTP ' + respuesta.status);
  return datos;
}

document.addEventListener('alpine:init', () => {
  Alpine.store('sesion', {
    token: leerLocal('tokenJwt') || '',
    nombre: leerLocal('nombreUsuario') || 'Guerrero Z',
    saldo: null,                       // null = todavía no se carga
    get activa() { return !!this.token; },
    get saldoTexto() {
      return this.saldo === null ? '…' : Number(this.saldo).toLocaleString('es-CL');
    },

    init() {
      if (this.token) this.cargarSaldo().catch(() => {});
    },
    async cargarSaldo() {
      const datos = await llamarApi('/api/saldo');
      this.saldo = datos.saldo;
    },
    iniciar(nombre, token) {
      this.token = token;
      this.nombre = nombre || 'Guerrero Z';
      this.saldo = null;
      guardarLocal('tokenJwt', token);
      guardarLocal('nombreUsuario', this.nombre);
      this.cargarSaldo().catch(() => {});
    },
    cerrar() {
      this.token = '';
      this.saldo = null;
      borrarLocal('tokenJwt');
      borrarLocal('nombreUsuario');
      borrarLocal('sesionIniciada');
    }
  });
});

function catalogoJuegos() {
  return {
    // --- estado ---
    juegos: [],            // registros cargados desde el JSON
    busqueda: '',          // texto del buscador (x-model)
    categoria: 'todas',    // filtro extra por categoría (x-model)
    cargando: true,        // true mientras fetch() no termina
    error: '',             // mensaje si algo falla ('' = sin error)
    ayudaVisible: false,   // controla la sección de ayuda (x-show)

    init() {
      // Si venimos del buscador de la barra superior: Planeta.html?q=ruleta
      const q = new URLSearchParams(window.location.search).get('q');
      if (q) this.busqueda = q;
      this.cargar();
    },

    async cargar() {
      this.cargando = true;
      this.error = '';
      const simular = new URLSearchParams(window.location.search).has('simularError');
      const url = simular ? 'datos/archivo-que-no-existe.json' : 'datos/juegos.json';

      try {
        const respuesta = await fetch(url);              // pide el archivo
        if (!respuesta.ok) {                            
          throw new Error('El servidor respondió ' + respuesta.status + ' al pedir ' + url + '.');
        }
        const datos = await respuesta.json();            // texto -> objetos JS
        if (!Array.isArray(datos)) {
          throw new Error('El JSON no tiene el formato esperado (debía ser una lista de juegos).');
        }
        this.juegos = datos;                             // se guarda en el estado
      } catch (e) {
        this.juegos = [];
        this.error = (e instanceof SyntaxError)
          ? 'El archivo JSON está mal escrito y no se pudo interpretar.'
          : (e.message.startsWith('El ') ? e.message : 'No se pudo conectar para obtener los juegos.');
      } finally {
        this.cargando = false;                           // pase lo que pase, termina la carga
      }
    },

    // getters: se recalculan solos cuando cambia busqueda o categoria 
    get categorias() {
      return [...new Set(this.juegos.map(j => j.categoria))].sort();
    },
    get filtrados() {
      const texto = normalizar(this.busqueda);
      return this.juegos.filter(j => {
        const coincideCategoria = this.categoria === 'todas' || j.categoria === this.categoria;
        const coincideTexto = texto === '' ||
          normalizar(j.nombre).includes(texto) ||
          normalizar(j.categoria).includes(texto) ||
          normalizar(j.planeta).includes(texto) ||
          normalizar(j.descripcion).includes(texto);
        return coincideCategoria && coincideTexto;
      });
    },

    claseEstado(j) {
      if (j.ruta) return 'text-bg-success';
      return j.estado === 'Mantención' ? 'text-bg-secondary' : 'text-bg-info';
    },
    textoEstado(j) {
      if (j.ruta) return 'Jugable';
      return j.estado === 'Mantención' ? 'Mantención' : 'Próximamente';
    },

    limpiarFiltros() {
      this.busqueda = '';
      this.categoria = 'todas';
    },
    formatoCLP
  };
}

/* ---------- Componente: Bóveda de Zeni (boveda.html) ---------------- */
function bovedaZeni() {
  const PRECIO_ZENI = 500;
  return {
    // formulario (x-model)
    cantidad: '',
    metodo: '',
    acepta: false,
    // resultados y estados
    errores: {},
    errorApi: '',
    enviado: false,
    resumen: null,
    recargas: [],
    cargando: false,        // true mientras se envía la recarga
    cargandoDatos: true,    // true mientras se carga saldo e historial

    init() {
      if (Alpine.store('sesion').activa) this.cargarDatos();
      else this.cargandoDatos = false;
    },

    async cargarDatos() {
      this.cargandoDatos = true;
      this.errorApi = '';
      try {
        const [, historial] = await Promise.all([
          Alpine.store('sesion').cargarSaldo(),
          llamarApi('/api/recargas')
        ]);
        this.recargas = historial;
      } catch (err) {
        this.errorApi = err.message;
      } finally {
        this.cargandoDatos = false;
      }
    },

    get total() {
      const c = Number(this.cantidad);
      return c > 0 ? c * PRECIO_ZENI : 0;
    },

    validar() {
      const e = {};
      const c = Number(this.cantidad);
      if (!this.cantidad || !Number.isInteger(c) || c < 1 || c > 1000) e.cantidad = 'La cantidad debe ser un número entero entre 1 y 1000 Zeni.';
      if (!this.metodo) e.metodo = 'Elige un método de pago.';
      if (!this.acepta) e.acepta = 'Debes aceptar que esta es una simulación con créditos virtuales.';
      this.errores = e;
      return Object.keys(e).length === 0;
    },

    async enviar() {
      this.enviado = false;
      this.errorApi = '';
      if (!this.validar()) return;

      this.cargando = true;
      try {
        const r = await llamarApi('/api/recargas', {
          method: 'POST',
          body: JSON.stringify({ cantidad: Number(this.cantidad), metodo: this.metodo })
        });
        this.resumen = { cantidad: Number(this.cantidad), total: r.total, metodo: this.metodo };
        Alpine.store('sesion').saldo = r.saldo;      // actualiza también la barra superior
        this.enviado = true;
        this.cantidad = ''; this.metodo = ''; this.acepta = false; this.errores = {};
        this.recargas = await llamarApi('/api/recargas');
      } catch (err) {
        this.errorApi = err.message;
      } finally {
        this.cargando = false;
      }
    },

    formatoCLP,
    formatoFecha(iso) {
      return new Date(iso).toLocaleString('es-CL');
    }
  };
}

/* ---------- Componente: Iniciar sesión ------------------------------ */
function formLogin() {
  return {
    identificador: '',
    clave: '',
    error: '',
    cargando: false,
    async enviar() {
      if (this.identificador.trim().length < 3) {
        this.error = 'Ingresa tu usuario o correo (mínimo 3 caracteres).';
        return;
      }
      if (this.clave.length < 1) {
        this.error = '¡Ki insuficiente! Debes ingresar tu contraseña.';
        return;
      }


      this.cargando = true;
      this.error = '';
      try {
        const respuesta = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identificador: this.identificador.trim(),
            clave: this.clave
          })
        });


        const resultado = await respuesta.json();


        if (!respuesta.ok) {
          throw new Error(resultado.mensaje || 'No fue posible iniciar sesión.');
        }


        // Aunque entre con su correo, la barra superior siempre mostrará su nombre de cuenta
        Alpine.store('sesion').iniciar(resultado.usuario || this.identificador.split('@')[0], resultado.token);
        window.location.href = 'index.html';
      } catch (err) {
        this.error = err.message;
      } finally {
        this.cargando = false;
      }
    }
  };
}


/* ---------- Componente: Registro ------------------------------------ */
function formRegistro() {
  return {
    correo: '', 
    cuenta: '', 
    clave: '', 
    nacimiento: '',
    errores: {}, 
    errorApi: '',
    mensajeExito: '',
    cargando: false,


    esMayorDeEdad(fecha) {
      const nac = new Date(fecha);
      if (isNaN(nac)) return false;
      const hoy = new Date();
      let edad = hoy.getFullYear() - nac.getFullYear();
      const m = hoy.getMonth() - nac.getMonth();
      if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) edad--;
      return edad >= 18;
    },


    async enviar() {
      this.mensajeExito = '';
      this.errorApi = '';
      const e = {};
      if (!EMAIL_VALIDO.test(this.correo.trim())) e.correo = 'Ingresa un correo válido.';
      if (this.cuenta.trim().length < 3) e.cuenta = 'El nombre de cuenta debe tener al menos 3 caracteres.';
      if (this.clave.length < 8) e.clave = 'La contraseña debe tener al menos 8 caracteres.'; // <-- Cambiar 6 por 8
      if (!this.nacimiento) e.nacimiento = 'Indica tu fecha de nacimiento.';
      else if (!this.esMayorDeEdad(this.nacimiento)) e.nacimiento = 'Debes ser mayor de 18 años para registrarte.';
      this.errores = e;
      if (Object.keys(e).length > 0) return;


      this.cargando = true;
      try {
        const respuesta = await fetch('/api/registro', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            usuario: this.cuenta.trim(),
            clave: this.clave,
            correo: this.correo.trim()
          })
        });


        const resultado = await respuesta.json();


        if (!respuesta.ok) {
          throw new Error(resultado.mensaje || 'No se pudo registrar el usuario.');
        }


        this.mensajeExito = resultado.mensaje;
        this.correo = '';
        this.cuenta = '';
        this.clave = '';
        this.nacimiento = '';
      } catch (err) {
        this.errorApi = err.message;
      } finally {
        this.cargando = false;
      }
    }
  };
}


/* =====================================================================
   MODO PRÁCTICA DE LOS JUEGOS
   Los juegos usan "fichas de práctica" guardadas en este navegador.
   No tocan el saldo de Zeni de la Bóveda (ese vive en el servidor).
   ===================================================================== */
const FICHAS_INICIALES = 1000;

function leerFichas() {
  const guardado = leerLocal('fichasPractica');
  const n = Number(guardado);
  return guardado !== null && Number.isFinite(n) && n >= 0 ? Math.floor(n) : FICHAS_INICIALES;
}
function guardarFichas(n) {
  guardarLocal('fichasPractica', String(Math.max(0, Math.floor(n))));
}
// Entero al azar entre 0 y n-1, con el generador seguro del navegador.
function azar(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}

/* ---------- Componente: Blackjack (blackjack.html) ------------------- */
const PALOS = [
  { s: '♠', roja: false }, { s: '♥', roja: true },
  { s: '♦', roja: true },  { s: '♣', roja: false }
];
const RANGOS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
let contadorCartas = 0;

function valorMano(mano) {
  let total = 0, ases = 0;
  for (const c of mano) {
    if (c.rango === 'A') { ases++; total += 11; }
    else if (c.rango === 'J' || c.rango === 'Q' || c.rango === 'K') total += 10;
    else total += Number(c.rango);
  }
  while (total > 21 && ases > 0) { total -= 10; ases--; }   // el As pasa de 11 a 1
  return total;
}

function blackjack() {
  return {
    fichas: leerFichas(),
    apuesta: 50,
    apuestaActual: 0,
    valoresFicha: [10, 50, 100, 500],
    mazo: [],
    jugador: [],
    crupier: [],
    fase: 'apostando',        // apostando | jugando | crupier | fin
    resultado: '',            // gana | pierde | empate | blackjack
    mensaje: 'Elige tu apuesta y reparte.',
    ocultarCrupier: false,

    get totalJugador() { return valorMano(this.jugador); },
    get totalCrupier() {
      return this.ocultarCrupier ? valorMano(this.crupier.slice(0, 1)) : valorMano(this.crupier);
    },
    get enRonda() { return this.fase === 'jugando' || this.fase === 'crupier'; },
    get puedeDoblar() {
      return this.fase === 'jugando' && this.jugador.length === 2 && this.fichas >= this.apuestaActual;
    },
    get sinFichas() { return !this.enRonda && this.fichas < 10; },

    nuevoMazo() {
      const m = [];
      for (const p of PALOS) for (const r of RANGOS) m.push({ rango: r, palo: p.s, roja: p.roja });
      for (let i = m.length - 1; i > 0; i--) {           // mezcla Fisher-Yates
        const j = azar(i + 1);
        [m[i], m[j]] = [m[j], m[i]];
      }
      return m;
    },
    sacar() {
      if (this.mazo.length < 15) this.mazo = this.nuevoMazo();
      return { ...this.mazo.pop(), id: ++contadorCartas };
    },
    elegirApuesta(v) { if (!this.enRonda) this.apuesta = v; },
    reiniciar() { this.fichas = FICHAS_INICIALES; guardarFichas(this.fichas); this.mensaje = 'Fichas restauradas. ¡Suerte!'; this.resultado = ''; },

    repartir() {
      if (this.enRonda) return;
      if (this.apuesta > this.fichas) { this.mensaje = 'No tienes fichas para esa apuesta. Elige una menor.'; this.resultado = 'pierde'; return; }
      this.resultado = '';
      this.fichas -= this.apuesta;
      this.apuestaActual = this.apuesta;
      guardarFichas(this.fichas);
      this.jugador = [this.sacar(), this.sacar()];
      this.crupier = [this.sacar(), this.sacar()];
      this.ocultarCrupier = true;
      this.fase = 'jugando';
      this.mensaje = 'Tu turno: pide carta o plántate.';
      if (valorMano(this.jugador) === 21) this.plantarse();   // blackjack natural
    },
    pedir() {
      if (this.fase !== 'jugando') return;
      this.jugador.push(this.sacar());
      const t = this.totalJugador;
      if (t > 21) this.resolver();
      else if (t === 21) this.plantarse();
    },
    plantarse() {
      if (this.fase !== 'jugando') return;
      this.fase = 'crupier';
      this.ocultarCrupier = false;
      this.mensaje = 'Turno del crupier…';
      const paso = () => {
        if (valorMano(this.crupier) < 17) { this.crupier.push(this.sacar()); setTimeout(paso, 650); }
        else this.resolver();
      };
      setTimeout(paso, 650);
    },
    doblar() {
      if (!this.puedeDoblar) return;
      this.fichas -= this.apuestaActual;
      this.apuestaActual *= 2;
      guardarFichas(this.fichas);
      this.jugador.push(this.sacar());
      if (this.totalJugador > 21) this.resolver(); else this.plantarse();
    },
    resolver() {
      this.ocultarCrupier = false;
      this.fase = 'fin';
      const j = valorMano(this.jugador), c = valorMano(this.crupier);
      const bjJ = this.jugador.length === 2 && j === 21;
      const bjC = this.crupier.length === 2 && c === 21;
      const ap = this.apuestaActual;
      let pago = 0;
      if (j > 21) {
        this.resultado = 'pierde'; this.mensaje = 'Te pasaste de 21. Pierdes ' + ap + ' fichas.';
      } else if (bjJ && !bjC) {
        pago = Math.floor(ap * 2.5); this.resultado = 'blackjack'; this.mensaje = '¡Blackjack! Ganas ' + (pago - ap) + ' fichas.';
      } else if (bjC && !bjJ) {
        this.resultado = 'pierde'; this.mensaje = 'El crupier tiene blackjack. Pierdes ' + ap + ' fichas.';
      } else if (c > 21 || j > c) {
        pago = ap * 2; this.resultado = 'gana'; this.mensaje = '¡Ganas ' + ap + ' fichas!';
      } else if (j === c) {
        pago = ap; this.resultado = 'empate'; this.mensaje = 'Empate: recuperas tu apuesta.';
      } else {
        this.resultado = 'pierde'; this.mensaje = 'Gana el crupier. Pierdes ' + ap + ' fichas.';
      }
      this.fichas += pago;
      guardarFichas(this.fichas);
    }
  };
}

/* ---------- Componente: Tragamonedas Shenlong (tragamonedas.html) ---- */
const SIMBOLOS_TRAGA = [
  { id: 'e1', estrellas: 1 }, { id: 'e2', estrellas: 2 }, { id: 'e3', estrellas: 3 },
  { id: 'e4', estrellas: 4 }, { id: 'e5', estrellas: 5 }, { id: 'e6', estrellas: 6 },
  { id: 'e7', estrellas: 7 }, { id: 'dragon', icono: '🐉' }
];

function tragamonedas() {
  return {
    fichas: leerFichas(),
    apuesta: 10,
    valoresApuesta: [5, 10, 25, 50],
    simbolos: SIMBOLOS_TRAGA,
    rodillos: [SIMBOLOS_TRAGA[0], SIMBOLOS_TRAGA[3], SIMBOLOS_TRAGA[6]],
    girando: [false, false, false],
    ganadores: [false, false, false],
    activo: false,
    resultado: '',
    mensaje: 'Elige tu apuesta y gira.',

    get sinFichas() { return !this.activo && this.fichas < 5; },
    elegirApuesta(v) { if (!this.activo) this.apuesta = v; },
    reiniciar() { this.fichas = FICHAS_INICIALES; guardarFichas(this.fichas); this.mensaje = 'Fichas restauradas. ¡Suerte!'; this.resultado = ''; },
    estrellas(s) { return s.estrellas ? '★'.repeat(s.estrellas) : ''; },

    girar() {
      if (this.activo) return;
      if (this.apuesta > this.fichas) { this.mensaje = 'No tienes fichas para esa apuesta. Elige una menor.'; this.resultado = 'pierde'; return; }
      const apostado = this.apuesta;
      this.activo = true;
      this.resultado = '';
      this.mensaje = 'Girando…';
      this.ganadores = [false, false, false];
      this.fichas -= apostado;
      guardarFichas(this.fichas);

      const finales = [0, 1, 2].map(() => SIMBOLOS_TRAGA[azar(SIMBOLOS_TRAGA.length)]);
      this.girando = [true, true, true];
      const relojes = [0, 1, 2].map(i =>
        setInterval(() => { this.rodillos[i] = SIMBOLOS_TRAGA[azar(SIMBOLOS_TRAGA.length)]; }, 70)
      );
      [900, 1400, 1900].forEach((ms, i) => setTimeout(() => {
        clearInterval(relojes[i]);
        this.rodillos[i] = finales[i];
        this.girando[i] = false;
        if (i === 2) this.evaluar(apostado);
      }, ms));
    },
    evaluar(apostado) {
      const ids = this.rodillos.map(s => s.id);
      let mult = 0;
      if (ids[0] === ids[1] && ids[1] === ids[2]) {
        mult = ids[0] === 'dragon' ? 25 : 10;
        this.ganadores = [true, true, true];
      } else if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) {
        mult = 2;
        this.ganadores = ids.map((id, i) => ids.filter(x => x === id).length === 2);
      }
      const ganancia = apostado * mult;
      this.fichas += ganancia;
      guardarFichas(this.fichas);
      if (mult === 0) { this.resultado = 'pierde'; this.mensaje = 'Sin premio esta vez. Pierdes ' + apostado + ' fichas.'; }
      else if (mult === 25) { this.resultado = 'gana'; this.mensaje = '¡Shenlong aparece! Ganas ' + ganancia + ' fichas.'; }
      else { this.resultado = 'gana'; this.mensaje = '¡Ganas ' + ganancia + ' fichas!'; }
      this.activo = false;
    }
  };
}
