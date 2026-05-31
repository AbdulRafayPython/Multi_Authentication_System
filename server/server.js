const app = require('./app');
const config = require('./config');

app.listen(config.port, () => {
  console.log(`\n  MAS server running → http://localhost:${config.port}\n`);
});
