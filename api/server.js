const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");


const app = express();
app.use(express.json({ limit: "20kb" }));

function exigirToken(req, res, next) {
  const cabecera = req.headers.authorization || "";
  const [tipo, token] = cabecera.split(" ");
  if (tipo !== "Bearer" || !token) {
    return res.status(401).json({ mensaje: "Falta el token. Inicia sesión." });
  }
  try {
    const datos = jwt.verify(token, JWT_SECRET);
    req.usuarioId = datos.sub;
    next();
  } catch (error) {
    return res.status(401).json({ mensaje: "Token inválido o vencido." });
  }
}


const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error("Falta la variable de entorno JWT_SECRET.");
  process.exit(1);
}
const cliente = new MongoClient(uri);
let usuarios;
let recargas;


app.get("/api/perfil", exigirToken, async (req, res) => {
  try {
    const persona = await usuarios.findOne(
      { _id: new ObjectId(req.usuarioId) },
      { projection: { usuario: 1, correo: 1, activo: 1, _id: 0 } }
    );
    if (!persona) {
      return res.status(404).json({ mensaje: "Usuario no encontrado." });
    }
    res.json(persona);
  } catch (error) {
    console.error("GET /api/perfil:", error.message);
    res.status(500).json({ mensaje: "No se pudo cargar el perfil." });
  }
});

app.get("/api/saldo", exigirToken, async (req, res) => {
  try {
    const persona = await usuarios.findOne(
      { _id: new ObjectId(req.usuarioId) },
      { projection: { saldo: 1, _id: 0 } }
    );
    if (!persona) {
      return res.status(404).json({ mensaje: "Usuario no encontrado." });
    }
    res.json({ saldo: persona.saldo || 0 });
  } catch (error) {
    console.error("GET /api/saldo:", error.message);
    res.status(500).json({ mensaje: "No se pudo cargar el saldo." });
  }
});

const PRECIO_ZENI = 500;
const METODOS_PAGO = ["Tarjeta de débito", "Tarjeta de crédito", "Transferencia"];

app.post("/api/recargas", exigirToken, async (req, res) => {
  try {
    const cantidad = Number(req.body?.cantidad);
    const metodo = String(req.body?.metodo || "").trim();

    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 1000) {
      return res.status(400).json({ mensaje: "La cantidad debe ser un número entero entre 1 y 1000 Zeni." });
    }
    if (!METODOS_PAGO.includes(metodo)) {
      return res.status(400).json({ mensaje: "Elige un método de pago válido." });
    }

    const usuarioId = new ObjectId(req.usuarioId);
    const total = cantidad * PRECIO_ZENI;

    const actualizado = await usuarios.findOneAndUpdate(
      { _id: usuarioId, activo: true },
      { $inc: { saldo: cantidad } },
      { returnDocument: "after", projection: { saldo: 1, _id: 0 } }
    );
    if (!actualizado) {
      return res.status(404).json({ mensaje: "Usuario no encontrado." });
    }

    await recargas.insertOne({ usuarioId, cantidad, total, metodo, creadoEn: new Date() });
    res.status(201).json({
      mensaje: "Recarga exitosa: +" + cantidad + " Zeni.",
      saldo: actualizado.saldo,
      total
    });
  } catch (error) {
    console.error("POST /api/recargas:", error.message);
    res.status(500).json({ mensaje: "No se pudo procesar la recarga." });
  }
});

app.get("/api/recargas", exigirToken, async (req, res) => {
  try {
    const lista = await recargas
      .find({ usuarioId: new ObjectId(req.usuarioId) }, { projection: { _id: 0, usuarioId: 0 } })
      .sort({ creadoEn: -1 })
      .limit(50)
      .toArray();
    res.json(lista);
  } catch (error) {
    console.error("GET /api/recargas:", error.message);
    res.status(500).json({ mensaje: "No se pudo cargar el historial." });
  }
});

app.post("/api/registro", async (req, res) => {
  try {
    const usuario = String(req.body?.usuario || "").trim();
    const correo = String(req.body?.correo || "").trim();
    const clave = req.body?.clave;


    if (usuario.length < 3 || !correo.includes("@") || typeof clave !== "string" || clave.length < 8) {
      return res.status(400).json({
        mensaje: "Usa un usuario de al menos 3 caracteres, un correo válido y una clave de al menos 8."
      });
    }


    const usuarioNormalizado = usuario.toLowerCase();
    const correoNormalizado = correo.toLowerCase();


    const existente = await usuarios.findOne({
      $or: [{ usuarioNormalizado }, { correoNormalizado }]
    });
    if (existente) {
      return res.status(409).json({ mensaje: "Ese usuario o correo ya está registrado." });
    }


    const claveHash = await bcrypt.hash(clave, 12);
    await usuarios.insertOne({
      usuario,
      usuarioNormalizado,
      correo,
      correoNormalizado,
      claveHash,
      activo: true,
      creadoEn: new Date()
    });
    res.status(201).json({ mensaje: "Cuenta creada. Ya puedes iniciar sesión." });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ mensaje: "Ese usuario o correo ya está registrado." });
    }
    console.error("POST /api/registro:", error.message);
    res.status(500).json({ mensaje: "No se pudo crear la cuenta." });
  }
});


app.post("/api/login", async (req, res) => {
  try {
    const identificador = String(req.body?.identificador || req.body?.usuario || req.body?.correo || "")
      .trim()
      .toLowerCase();
    const clave = req.body?.clave;


    if (!identificador || typeof clave !== "string" || !clave) {
      return res.status(400).json({ mensaje: "Completa usuario o correo y clave." });
    }


    const persona = await usuarios.findOne({
      activo: true,
      $or: [
        { usuarioNormalizado: identificador },
        { correoNormalizado: identificador }
      ]
      
    });


    const coincide = persona && await bcrypt.compare(clave, persona.claveHash);
    if (!coincide) {
      return res.status(401).json({ mensaje: "Usuario/correo o clave incorrectos." });
    }
   const token = jwt.sign(
  { sub: String(persona._id), usuario: persona.usuario },
  JWT_SECRET,
  { expiresIn: "2h" }
);
res.json({ mensaje: "Credenciales correctas.", usuario: persona.usuario, token });
  } catch (error) {
    console.error("POST /api/login:", error.message);
    res.status(500).json({ mensaje: "No se pudo iniciar sesión." });
  }
});


async function iniciar() {
  await cliente.connect();
  usuarios = cliente.db("curso_web").collection("usuarios");
  recargas = cliente.db("curso_web").collection("recargas");
await recargas.createIndex({ usuarioId: 1, creadoEn: -1 });
  await usuarios.createIndex({ usuarioNormalizado: 1 }, { unique: true });
  await usuarios.createIndex({ correoNormalizado: 1 }, { unique: true, sparse: true });
  app.listen(3000, "127.0.0.1", () => {
    console.log("API disponible solo en 127.0.0.1:3000");
  });
}


iniciar().catch((error) => {
  console.error("No se pudo iniciar la API:", error.message);
  process.exit(1);
});