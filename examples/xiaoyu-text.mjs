// Run from the SDK examples directory: npm install openai @anthropic-ai/sdk
const [mode, prompt, ...flags] = process.argv.slice(2);
if (!['responses', 'chat', 'anthropic'].includes(mode) || !prompt) {
  console.error('Usage: node xiaoyu-text.mjs responses|chat|anthropic PROMPT [--stream]');
  process.exit(2);
}

const apiKey = process.env.XIAOYU_API_KEY;
if (!apiKey) throw new Error('Set XIAOYU_API_KEY using the project Key issued by CLEC.');
const root = (process.env.XIAOYU_API_ROOT || 'https://open.ichinese.cn/xiaoyu').replace(/\/$/, '');
const model = 'xiaoyu';
const messages = [{ role: 'user', content: prompt }];
const stream = flags.includes('--stream');

if (mode === 'anthropic') {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ baseURL: root, apiKey, maxRetries: 0 });
  const params = { model, max_tokens: 512, messages };
  if (stream) {
    const result = client.messages.stream(params);
    for await (const event of result) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        process.stdout.write(event.delta.text);
      }
    }
    process.stdout.write('\n');
    const final = await result.finalMessage();
    if (final.stop_reason !== 'end_turn')
      throw new Error(`Messages stream ended with stop_reason=${final.stop_reason}.`);
  } else {
    const reply = await client.messages.create(params);
    console.log(
      reply.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join(''),
    );
  }
} else {
  const { default: OpenAI } = await import('openai');
  const client = new OpenAI({ baseURL: `${root}/v1`, apiKey, maxRetries: 0 });
  if (mode === 'chat' && stream) {
    const result = await client.chat.completions.create({ model, messages, stream: true });
    let finishReason;
    for await (const chunk of result) {
      for (const choice of chunk.choices) {
        if (choice.delta.content) process.stdout.write(choice.delta.content);
        finishReason = choice.finish_reason ?? finishReason;
      }
    }
    process.stdout.write('\n');
    if (finishReason !== 'stop') throw new Error(`Chat stream ended with finish_reason=${finishReason}.`);
  } else if (mode === 'chat') {
    const reply = await client.chat.completions.create({ model, messages });
    console.log(reply.choices[0].message.content);
  } else if (stream) {
    const result = await client.responses.create({ model, input: prompt, store: false, stream: true });
    let completed = false;
    for await (const event of result) {
      if (event.type === 'response.output_text.delta') process.stdout.write(event.delta);
      if (event.type === 'response.completed') completed = true;
    }
    process.stdout.write('\n');
    if (!completed) throw new Error('Responses stream ended without response.completed.');
  } else {
    const reply = await client.responses.create({ model, input: prompt, store: false });
    console.log(reply.output_text);
  }
}
