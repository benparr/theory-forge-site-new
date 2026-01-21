import dotenv from 'dotenv';

dotenv.config();

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  slack: {
    botToken: requireEnv('SLACK_BOT_TOKEN'),
    signingSecret: requireEnv('SLACK_SIGNING_SECRET'),
    appToken: process.env.SLACK_APP_TOKEN, // Optional for socket mode
  },
  rippling: {
    apiKey: requireEnv('RIPPLING_API_KEY'),
    baseUrl: process.env.RIPPLING_API_BASE_URL || 'https://api.rippling.com',
  },
  anthropic: {
    apiKey: requireEnv('ANTHROPIC_API_KEY'),
  },
  allowedChannelIds: process.env.ALLOWED_CHANNEL_IDS?.split(',').filter(Boolean) || [],
};
