const mongoose = require("mongoose");
require('dotenv').config();
let dbConnection;
let soporteTransaccionesMongo = null;
let avisoMongoSinTransacciones = false;

async function connectDB(){
	 //'mongodb://127.0.0.1/exampleDB'
	 try{
		if(dbConnection) return dbConnection;
			if (!process.env.MONGO_URI) {
				console.warn('MongoDB sin configurar: agregá MONGO_URI en un archivo .env.');
				return null;
			}
			dbConnection = await mongoose.connect(process.env.MONGO_URI, {
				serverSelectionTimeoutMS: 5000
			})
			console.log('MongoDB connected successfully');
		 return dbConnection;
	}catch(error){
		console.error('Error connecting to MongoDB:', error.message);
		return null;
	}
}

const checkDatabase = (req, res, next) => {
    if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({
            error: "Database not ready"
        });
    }
    next();
};

async function ejecutarConTransaccionMongo(accion){
	if(soporteTransaccionesMongo === null){
		const hello = await mongoose.connection.db.admin().command({hello: 1});
		soporteTransaccionesMongo = Boolean(hello.setName || hello.msg == "isdbgrid");
	}
	if(!soporteTransaccionesMongo){
		if(!avisoMongoSinTransacciones){
			avisoMongoSinTransacciones = true;
			console.warn("MongoDB no es replica set ni cluster: las operaciones se ejecutarán sin transacción multidocumento.");
		}
		return await accion(null);
	}
	const session = await mongoose.startSession();
	let resultado;
	try{
		await session.withTransaction(async()=>{ resultado = await accion(session); });
		return resultado;
	}finally{ await session.endSession(); }
}

module.exports = { connectDB, checkDatabase, ejecutarConTransaccionMongo };
