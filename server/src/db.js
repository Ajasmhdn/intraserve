const mongoose = require("mongoose");

async function connectDatabase(uri) {
  if (!uri) throw new Error("MongoDB connection string is required.");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
}

module.exports = { connectDatabase };
