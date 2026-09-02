const app = require("./src/app");
const { connectDatabase } = require("./src/database");
const { env } = require("./src/config");

if (process.env.NODE_ENV !== "production") {
  connectDatabase()
    .then(() => app.listen(env.port, () => console.log(`SkillSwap API listening on ${env.port}`)))
    .catch((error) => {
      console.error("Unable to start API:", error.message);
      process.exitCode = 1;
    });
}

module.exports = app;
