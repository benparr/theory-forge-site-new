import { App, GenericMessageEvent, AppMentionEvent } from '@slack/bolt';
import { RipplingAgent } from '../llm/agent';
import { config } from '../config';

export function registerHandlers(app: App, agent: RipplingAgent): void {
  // Handle direct messages to the bot
  app.message(async ({ message, say, client }) => {
    const msg = message as GenericMessageEvent;

    // Ignore bot messages and message edits
    if (msg.subtype || msg.bot_id) {
      return;
    }

    // Check if this is a DM (direct message)
    const channelInfo = await client.conversations.info({ channel: msg.channel });
    const isDM = channelInfo.channel?.is_im;

    if (!isDM) {
      // In channels, only respond to @mentions (handled separately)
      return;
    }

    await handleQuery(msg.text || '', msg.channel, msg.ts, say, client);
  });

  // Handle @mentions in channels
  app.event('app_mention', async ({ event, say, client }) => {
    const mention = event as AppMentionEvent;

    // Check if channel is allowed (if restrictions are configured)
    if (config.allowedChannelIds.length > 0 && !config.allowedChannelIds.includes(mention.channel)) {
      await say({
        text: "I'm not configured to respond in this channel. Please contact your admin.",
        thread_ts: mention.ts,
      });
      return;
    }

    // Remove the bot mention from the query
    const query = mention.text.replace(/<@[A-Z0-9]+>/g, '').trim();

    if (!query) {
      await say({
        text: "Hi! I can help you query employee information from Rippling. Try asking something like:\n• \"When did John Smith start?\"\n• \"What's Sarah's salary?\"\n• \"Who works in Engineering?\"\n• \"Tell me about Jane Doe\"",
        thread_ts: mention.ts,
      });
      return;
    }

    await handleQuery(query, mention.channel, mention.ts, say, client);
  });

  // Handle slash command (optional)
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

    // Check if channel is allowed
    if (config.allowedChannelIds.length > 0 && !config.allowedChannelIds.includes(command.channel_id)) {
      await respond({
        text: "I'm not configured to respond in this channel.",
        response_type: 'ephemeral',
      });
      return;
    }

    try {
      await respond({
        text: '🔍 Looking that up...',
        response_type: 'ephemeral',
      });

      const response = await agent.processQuery(query);

      await respond({
        text: response,
        response_type: 'ephemeral', // Only visible to the user who invoked
      });
    } catch (error) {
      console.error('Error processing slash command:', error);
      await respond({
        text: `Sorry, I encountered an error: ${(error as Error).message}`,
        response_type: 'ephemeral',
      });
    }
  });

  async function handleQuery(
    query: string,
    channel: string,
    threadTs: string,
    say: (msg: { text: string; thread_ts?: string }) => Promise<unknown>,
    client: App['client']
  ): Promise<void> {
    if (!query.trim()) {
      return;
    }

    // Show typing indicator
    try {
      // Add a reaction to show we're processing
      await client.reactions.add({
        channel,
        timestamp: threadTs,
        name: 'eyes',
      });
    } catch {
      // Ignore reaction errors
    }

    try {
      const response = await agent.processQuery(query);

      await say({
        text: response,
        thread_ts: threadTs,
      });

      // Remove the processing reaction and add a checkmark
      try {
        await client.reactions.remove({
          channel,
          timestamp: threadTs,
          name: 'eyes',
        });
        await client.reactions.add({
          channel,
          timestamp: threadTs,
          name: 'white_check_mark',
        });
      } catch {
        // Ignore reaction errors
      }
    } catch (error) {
      console.error('Error processing query:', error);

      await say({
        text: `Sorry, I encountered an error while processing your request: ${(error as Error).message}`,
        thread_ts: threadTs,
      });

      // Add error reaction
      try {
        await client.reactions.remove({
          channel,
          timestamp: threadTs,
          name: 'eyes',
        });
        await client.reactions.add({
          channel,
          timestamp: threadTs,
          name: 'x',
        });
      } catch {
        // Ignore reaction errors
      }
    }
  }
}
