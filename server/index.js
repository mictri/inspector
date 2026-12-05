import express from 'express';
import cors from 'cors';
import fetchHtmlRouter from './routes/fetch-html.js';
import w3cRouter from './routes/w3c.js';
import pagespeedRouter from './routes/pagespeed.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, message: 'Server is running' });
});

app.use('/api', fetchHtmlRouter);
app.use('/api', w3cRouter);
app.use('/api', pagespeedRouter);

app.listen(PORT, () => {
  console.log(`Node.js server listening on http://localhost:${PORT}`);
});