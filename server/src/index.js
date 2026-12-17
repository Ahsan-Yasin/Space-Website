import Anthropic from '@anthropic-ai/sdk';
import { createApp } from './app.js';
import { connectMongo } from './db.js';

const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const port = Number(process.env.PORT) || 8787;

const anthropic = process.env.ANTHROPIC_API_KEY ? new Anthropic({ maxRetries: 1, timeout: 60_000 }) : null;
if (!anthropic) console.warn('[server] ANTHROPIC_API_KEY is not set: /api/chat will return not_configured');

const mongoEnabled = process.env.MONGODB_URI ? await connectMongo(process.env.MONGODB_URI) : false;

const app = createApp({ anthropic, model, mongoEnabled });
app.listen(port, () => console.log(`[server] listening on http://localhost:${port} (model ${model}, mongo ${mongoEnabled})`));
