import app from './app.js';

const port = process.env.PORT === undefined ? 3000 : Number(process.env.PORT);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Calculator API listening on port ${port}`);
});
