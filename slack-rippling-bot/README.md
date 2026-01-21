# Slack Rippling Bot

A Slack bot that lets you query employee information from Rippling using natural language. Ask questions like "When did John start?" or "What's Sarah's salary?" and get instant answers.

## Features

- **Natural Language Queries**: Ask questions in plain English - no commands to memorize
- **LLM-Powered**: Uses Claude to understand your intent and formulate responses
- **Multiple Interfaces**: Works via @mentions, DMs, or `/rippling` slash command
- **Privacy-Conscious**: Responses can be ephemeral (only visible to you)
- **Serverless Ready**: Deploy to Vercel with minimal configuration

## Quick Start

### Prerequisites

- Node.js 18+
- A Slack workspace where you can create apps
- Rippling API access (see below)
- Anthropic API key

### 1. Clone and Install

```bash
cd slack-rippling-bot
npm install
```

### 2. Set Up Environment Variables

```bash
cp .env.example .env
```

Edit `.env` with your credentials (see setup sections below).

### 3. Run Locally

```bash
npm run dev
```

## Setup Guide

### Slack App Setup

1. **Create a Slack App**
   - Go to [api.slack.com/apps](https://api.slack.com/apps)
   - Click "Create New App" → "From scratch"
   - Name it (e.g., "Rippling Assistant") and select your workspace

2. **Configure Bot Permissions**
   - Go to "OAuth & Permissions" in the sidebar
   - Under "Scopes" → "Bot Token Scopes", add:
     - `app_mentions:read` - To respond to @mentions
     - `chat:write` - To send messages
     - `im:history` - To read DMs
     - `im:read` - To access DM channels
     - `reactions:read` - To see reactions
     - `reactions:write` - To add processing indicators
     - `commands` - For slash commands

3. **Enable Events**
   - Go to "Event Subscriptions"
   - Turn on "Enable Events"
   - Request URL: `https://your-domain.vercel.app/api/slack`
   - Subscribe to bot events:
     - `app_mention`
     - `message.im`

4. **Create Slash Command** (Optional)
   - Go to "Slash Commands"
   - Click "Create New Command"
   - Command: `/rippling`
   - Request URL: `https://your-domain.vercel.app/api/slack`
   - Description: "Query employee info from Rippling"

5. **Install App**
   - Go to "Install App" and click "Install to Workspace"
   - Copy the "Bot User OAuth Token" (starts with `xoxb-`)

6. **Get Signing Secret**
   - Go to "Basic Information"
   - Copy the "Signing Secret"

7. **For Local Development (Socket Mode)**
   - Go to "Socket Mode" and enable it
   - Create an App-Level Token with `connections:write` scope
   - Copy the token (starts with `xapp-`)

### Rippling API Setup

Rippling provides API access for authorized integrations. Here's how to get access:

#### Option 1: Platform API (Recommended)

1. **Contact Rippling Support**
   - Log into your Rippling admin account
   - Go to IT Management → API → Request API Access
   - Or email: support@rippling.com

2. **Required Scopes**
   - Request access to the Platform API with these scopes:
     - `employee:read` - Read employee information
     - `company:read` - Read company information
     - `compensation:read` - Read salary data (if needed)
     - `time_off:read` - Read PTO data (if needed)

3. **Generate API Key**
   - Once approved, go to IT Management → API
   - Create a new API key
   - Save the key securely - it won't be shown again

#### Option 2: OAuth Integration

If you're building this for multiple companies:

1. Register as a Rippling partner at [rippling.com/partners](https://rippling.com/partners)
2. Create an OAuth application
3. Implement the OAuth flow to get access tokens per company

#### API Endpoints Used

This bot uses the following Rippling API endpoints:
- `GET /platform/api/employees` - List all employees
- `GET /platform/api/employees/{id}` - Get employee details
- `GET /platform/api/employees/{id}/compensation` - Get salary info
- `GET /platform/api/employees/{id}/time-off` - Get PTO requests
- `GET /platform/api/companies/current` - Get company info
- `GET /platform/api/departments` - List departments

#### Permissions Note

The bot can only access data that your Rippling API key has permissions for. If salary queries return "not available", you may need to request additional scopes.

### Anthropic API Setup

1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Create an account or sign in
3. Go to API Keys and create a new key
4. Copy the key (starts with `sk-ant-`)

## Deployment

### Deploy to Vercel

1. **Install Vercel CLI**
   ```bash
   npm i -g vercel
   ```

2. **Add Environment Variables**
   ```bash
   vercel secrets add slack-bot-token "xoxb-your-token"
   vercel secrets add slack-signing-secret "your-secret"
   vercel secrets add rippling-api-key "your-key"
   vercel secrets add anthropic-api-key "sk-ant-your-key"
   ```

3. **Deploy**
   ```bash
   vercel
   ```

4. **Update Slack App**
   - Go to your Slack app settings
   - Update Event Subscriptions URL to: `https://your-app.vercel.app/api/slack`
   - Update Slash Command URL to: `https://your-app.vercel.app/api/slack`

### Environment Variables Reference

| Variable | Required | Description |
|----------|----------|-------------|
| `SLACK_BOT_TOKEN` | Yes | Slack bot token (xoxb-...) |
| `SLACK_SIGNING_SECRET` | Yes | Slack signing secret |
| `SLACK_APP_TOKEN` | No | For Socket Mode local dev (xapp-...) |
| `RIPPLING_API_KEY` | Yes | Rippling API key |
| `RIPPLING_API_BASE_URL` | No | Rippling API URL (default: https://api.rippling.com) |
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key |
| `ALLOWED_CHANNEL_IDS` | No | Comma-separated channel IDs to restrict bot |

## Usage

### In Channels
Mention the bot with your question:
```
@Rippling Assistant When did John Smith start?
```

### In DMs
Just send a message directly to the bot:
```
What's the Engineering team headcount?
```

### Slash Command
```
/rippling Who reports to Sarah?
```

### Example Queries

- "When did [name] start?"
- "What's [name]'s salary?"
- "Tell me about [name]"
- "Who works in [department]?"
- "List everyone in Engineering"
- "What's [name]'s title?"
- "Who is [name]'s manager?"
- "Is [name] on PTO?"

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Slack User    │────▶│  Vercel/Lambda  │────▶│   Claude API    │
│                 │     │   (Bolt SDK)    │     │  (Query Parser) │
└─────────────────┘     └────────┬────────┘     └─────────────────┘
                                 │
                                 ▼
                        ┌─────────────────┐
                        │  Rippling API   │
                        │  (HR Data)      │
                        └─────────────────┘
```

1. User sends message in Slack
2. Slack sends event to your Vercel endpoint
3. Claude interprets the natural language query
4. Bot calls appropriate Rippling API endpoints
5. Claude formats the response
6. Bot sends reply back to Slack

## Security Considerations

- **API Keys**: Store all API keys as environment variables/secrets, never in code
- **Channel Restrictions**: Use `ALLOWED_CHANNEL_IDS` to limit where the bot responds
- **Salary Data**: The bot reminds users that compensation data is confidential
- **Audit Trail**: Consider logging queries for compliance
- **Permissions**: The bot can only access data allowed by your Rippling API scopes

## Troubleshooting

### Bot doesn't respond
- Check that Event Subscriptions URL is verified
- Ensure bot is invited to the channel
- Check Vercel function logs for errors

### "Compensation not available"
- Your Rippling API key may not have compensation scopes
- Contact Rippling support to request additional permissions

### Rate limiting
- The bot caches employee data for 5 minutes
- For high-volume usage, consider increasing cache TTL

## Local Development

For local development with Socket Mode:

1. Enable Socket Mode in your Slack app
2. Create an App-Level Token
3. Add `SLACK_APP_TOKEN` to your `.env`
4. Run `npm run dev`

This bypasses the need for a public URL during development.

## License

MIT
