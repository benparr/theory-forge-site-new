import { App, LogLevel } from '@slack/bolt';
import { config } from './config';
import { RipplingClient } from './rippling/client';
import { RipplingAgent } from './llm/agent';
import { registerHandlers } from './slack/handlers';

async function main() {
  console.log('Starting Slack Rippling Bot...');

  // Initialize Rippling client
  const ripplingClient = new RipplingClient(
    config.rippling.apiKey,
    config.rippling.baseUrl
  );

  // Initialize the LLM agent
  const agent = new RipplingAgent(config.anthropic.apiKey, ripplingClient);

  // Initialize Slack app
  const appOptions: ConstructorParameters<typeof App>[0] = {
    token: config.slack.botToken,
    signingSecret: config.slack.signingSecret,
    logLevel: LogLevel.INFO,
  };

  // Use Socket Mode if app token is provided (for local development)
  if (config.slack.appToken) {
    appOptions.socketMode = true;
    appOptions.appToken = config.slack.appToken;
    console.log('Running in Socket Mode (local development)');
  }

  const app = new App(appOptions);

  // Register message handlers
  registerHandlers(app, agent);

  // Start the app
  const port = process.env.PORT ? parseInt(process.env.PORT) : 3000;
  await app.start(port);

  console.log(`⚡️ Slack Rippling Bot is running on port ${port}!`);
  console.log('Bot is ready to answer questions about your team from Rippling.');

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    console.log('Received SIGTERM, shutting down gracefully...');
    await app.stop();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    console.log('Received SIGINT, shutting down gracefully...');
    await app.stop();
    process.exit(0);
  });
}

main().catch(error => {
  console.error('Failed to start bot:', error);
  process.exit(1);
});
