const mongoose = require("mongoose");

async function connectDatabase(uri) {
  if (!uri) throw new Error("MongoDB connection string is required.");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
}

async function withTransaction({ User, Ticket }, operation) {
  const connection = (User && User.db) || (Ticket && Ticket.db);
  if (!connection || typeof connection.startSession !== "function") {
    return operation(null);
  }

  const session = await connection.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = { connectDatabase, withTransaction };
