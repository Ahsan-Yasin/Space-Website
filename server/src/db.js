import mongoose from 'mongoose';

const TTL_SECONDS = 7 * 24 * 60 * 60;
export const MAX_STORED = 50;

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 2000 },
    sceneLabel: String,
    sceneUrl: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const conversationSchema = new mongoose.Schema({
  clientId: { type: String, required: true, unique: true, index: true },
  messages: { type: [messageSchema], default: [] },
  updatedAt: { type: Date, default: Date.now },
});
conversationSchema.index({ updatedAt: 1 }, { expireAfterSeconds: TTL_SECONDS });

export const Conversation = mongoose.models.Conversation ?? mongoose.model('Conversation', conversationSchema);

export async function connectMongo(uri, log = console) {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    log.log('[mongo] connected');
    return true;
  } catch (err) {
    log.error(`[mongo] connection failed, continuing without history (${err.name})`);
    return false;
  }
}

export async function appendMessages(clientId, msgs) {
  const now = new Date();
  await Conversation.updateOne(
    { clientId },
    {
      $push: { messages: { $each: msgs.map((m) => ({ ...m, at: now })), $slice: -MAX_STORED } },
      $set: { updatedAt: now },
    },
    { upsert: true },
  );
}

export async function getMessages(clientId) {
  const doc = await Conversation.findOne({ clientId }, { messages: 1, _id: 0 }).lean();
  return doc?.messages ?? [];
}

export async function clearMessages(clientId) {
  await Conversation.deleteOne({ clientId });
}
