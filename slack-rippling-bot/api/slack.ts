import { App, ExpressReceiver } from '@slack/bolt';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { RipplingClient } from '../src/rippling/client';
import { RipplingAgent } from '../src/llm/agent';

// Environment validation
function getEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// Create Express receiver for HTTP mode
const receiver = new ExpressReceiver({
  signingSecret: getEnv('SLACK_SIGNING_SECRET'),
  processBeforeResponse: true,
});

// Initialize clients
const ripplingClient = new RipplingClient(
  getEnv('RIPPLING_API_KEY'),
  process.env.RIPPLING_API_BASE_URL || 'https://api.rippling.com'
);

const agent = new RipplingAgent(getEnv('ANTHROPIC_API_KEY'), ripplingClient);

// Initialize Slack app
const app = new App({
  token: getEnv('SLACK_BOT_TOKEN'),
  receiver,
});

// Allowed channels (optional)
const allowedChannelIds = process.env.ALLOWED_CHANNEL_IDS?.split(',').filter(Boolean) || [];

// Handle @mentions
app.event('app_mention', async ({ event, say, client }) => {
  // Check channel restrictions
  if (allowedChannelIds.length > 0 && !allowedChannelIds.includes(event.channel)) {
    await say({
      text: "I'm not configured to respond in this channel.",
      thread_ts: event.ts,
    });
    return;
  }

  const query = event.text.replace(/<@[A-Z0-9]+>/g, '').trim();

  if (!query) {
    await say({
      text: "Hi! Ask me anything about your team from Rippling. For example:\n• \"When did John start?\"\n• \"What's Sarah's salary?\"\n• \"Who's in Engineering?\"",
      thread_ts: event.ts,
    });
    return;
  }

  // Add processing reaction
  try {
    await client.reactions.add({
      channel: event.channel,
      timestamp: event.ts,
      name: 'eyes',
    });
  } catch {
    // Ignore
  }

  try {
    const response = await agent.processQuery(query);

    await say({
      text: response,
      thread_ts: event.ts,
    });

    // Success reaction
    try {
      await client.reactions.remove({
        channel: event.channel,
        timestamp: event.ts,
        name: 'eyes',
      });
      await client.reactions.add({
        channel: event.channel,
        timestamp: event.ts,
        name: 'white_check_mark',
      });
    } catch {
      // Ignore
    }
  } catch (error) {
    console.error('Error:', error);

    await say({
      text: `Sorry, I encountered an error: ${(error as Error).message}`,
      thread_ts: event.ts,
    });

    try {
      await client.reactions.remove({
        channel: event.channel,
        timestamp: event.ts,
        name: 'eyes',
      });
      await client.reactions.add({
        channel: event.channel,
        timestamp: event.ts,
        name: 'x',
      });
    } catch {
      // Ignore
    }
  }
});

// Handle direct messages
app.message(async ({ message, say, client }) => {
  const msg = message as { subtype?: string; bot_id?: string; channel: string; text?: string; ts: string };

  if (msg.subtype || msg.bot_id) return;

  // Check if DM
  try {
    const info = await client.conversations.info({ channel: msg.channel });
    if (!info.channel?.is_im) return;
  } catch {
    return;
  }

  const query = msg.text?.trim();
  if (!query) return;

  try {
    await client.reactions.add({
      channel: msg.channel,
      timestamp: msg.ts,
      name: 'eyes',
    });
  } catch {
    // Ignore
  }

  try {
    const response = await agent.processQuery(query);

    await say({
      text: response,
      thread_ts: msg.ts,
    });

    try {
      await client.reactions.remove({
        channel: msg.channel,
        timestamp: msg.ts,
        name: 'eyes',
      });
      await client.reactions.add({
        channel: msg.channel,
        timestamp: msg.ts,
        name: 'white_check_mark',
      });
    } catch {
      // Ignore
    }
  } catch (error) {
    console.error('Error:', error);

    await say({
      text: `Sorry, I encountered an error: ${(error as Error).message}`,
      thread_ts: msg.ts,
    });
  }
});

// Handle slash command
app.command('/rippling', async ({ command, ack, respond }) => {
  await ack();

  const query = command.text.trim();

  if (!query) {
    await respond({
      text: "Please provide a query. Example: `/rippling When did John start?`",
      response_type: 'ephemeral',
    });
    return;
  }

  if (allowedChannelIds.length > 0 && !allowedChannelIds.includes(command.channel_id)) {
    await respond({
      text: "I'm not configured to respond in this channel.",
      response_type: 'ephemeral',
    });
    return;
  }

  try {
    const response = await agent.processQuery(query);
    await respond({
      text: response,
      response_type: 'ephemeral',
    });
  } catch (error) {
    console.error('Error:', error);
    await respond({
      text: `Sorry, I encountered an error: ${(error as Error).message}`,
      response_type: 'ephemeral',
    });
  }
});

// Vercel serverless function handler
export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Handle URL verification challenge
  if (req.body?.type === 'url_verification') {
    return res.status(200).json({ challenge: req.body.challenge });
  }

  // Process through Bolt
  await receiver.app(req as unknown as Parameters<typeof receiver.app>[0], res as unknown as Parameters<typeof receiver.app>[1]);
}
