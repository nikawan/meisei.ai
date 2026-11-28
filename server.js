import 'dotenv/config';
import express from 'express';
import OpenAI from 'openai';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const port = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: '1mb' }));

const demoReplies = [
  'いい質問だね！これはデモモードの回答だよ。AIと本当に会話するには、サーバーの .env ファイルに OpenAI API キーを設定してね。',
  'なるほど、気になることを教えてくれてありがとう！今はデモモードなので、決まったサンプル回答を返しているよ。APIキーを設定するとAIが質問に合わせて答えられるようになるよ。',
  '質問してくれてありがとう！本番のAI回答を有効にするには OPENAI_API_KEY の設定が必要だよ。'
];

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: process.env.OPENAI_API_KEY ? 'ai' : 'demo' });
});

app.post('/api/chat', async (req, res) => {
  const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const safeMessages = messages
    .filter(m => ['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    .slice(-12);
  if (!safeMessages.length) return res.status(400).json({ error: '質問を入力してください' });

  if (!process.env.OPENAI_API_KEY) {
    const lastQuestion = [...safeMessages].reverse().find(m => m.role === 'user')?.content || '';
    return res.json({
      answer: `「${lastQuestion.slice(0, 100)}」についての質問だね！\n\n今は画面と会話の動作を試せるデモモードだよ。AIによる個別回答を有効にするには、.env に OpenAI API キーを設定してサーバーを再起動してね。`,
      mode: 'demo'
    });
  }

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      instructions: 'あなたは「めいせい」という親しみやすい日本語のAIアシスタントです。わかりやすく丁寧に答えてください。知らないことは知らないと伝え、事実と推測を区別してください。危険な行為や個人情報の要求には安全に対応してください。',
      input: safeMessages.map(m => ({ role: m.role, content: m.content }))
    });
    res.json({ answer: response.output_text || 'ごめんね、回答を作れなかったよ。', mode: 'ai' });
  } catch (error) {
    console.error('OpenAI API error:', error?.message || error);
    res.status(500).json({ error: 'AIへの接続中にエラーが発生しました。API設定や利用上限を確認してください。' });
  }
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));
}

app.listen(port, () => console.log(`めいせい AI server: http://localhost:${port}`));
