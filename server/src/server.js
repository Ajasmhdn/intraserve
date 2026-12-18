const { createApp } = require("./app");
const { loadConfig } = require("./config/env");
const { connectDatabase } = require("./db");

async function start() {
  const config = loadConfig();
  await connectDatabase(config.MONGO_URI);
  const app = createApp({ config });
  const server = app.listen(config.PORT, () => {
    console.log(`IntraServe API listening on port ${config.PORT}`);
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (require.main === module) {
  start().catch((error) => {
    console.error(`Startup failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { start };
