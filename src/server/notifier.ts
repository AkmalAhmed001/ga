import crypto from 'crypto';
import dns from 'dns';
import net from 'net';
import {
  NotifierDeliveryReceipt,
  PersonalizedBriefing,
  UserDispatchRecord,
  UserProfile,
} from '../intelligence/types';

export interface ReceiptStore {
  recordDeliveryReceipts(receipts: NotifierDeliveryReceipt[], maxPerUser?: number): void;
  getDeliveryReceipts(userId?: string, limit?: number): NotifierDeliveryReceipt[];
}

export type DnsLookupAll = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

const LOCAL_HOST_SUFFIX = /(?:^|\.)(localhost|local|internal|home\.arpa)$/i;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud IMDS)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark 198.18.0.0/15
  if (a >= 224) return true; // multicast & reserved 224.0.0.0/4+
  return false;
}

/**
 * Returns true if an IPv4 or IPv6 literal belongs to any loopback, private, link-local,
 * ULA, CGNAT, multicast, reserved, or IPv4-mapped-private address range.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const stripped = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (!stripped) return true;

  const ipVersion = net.isIP(stripped);
  if (ipVersion === 4) {
    return isPrivateIpv4(stripped);
  }
  if (ipVersion !== 6) {
    return true;
  }

  // Exact unspecified / loopback
  if (stripped === '::' || stripped === '::1') return true;

  // IPv4-mapped IPv6 in dotted form (e.g. ::ffff:127.0.0.1)
  const v4MappedDotted = stripped.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4MappedDotted) {
    return isPrivateIpv4(v4MappedDotted[1]);
  }

  // IPv4-mapped IPv6 in hex form (e.g. ::ffff:7f00:1 or 0:0:0:0:0:ffff:7f00:1)
  const v4MappedHex = stripped.match(/^(?:0{0,4}:){0,5}:ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (v4MappedHex) {
    const hi = parseInt(v4MappedHex[1], 16);
    const lo = parseInt(v4MappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateIpv4(ipv4);
  }

  // Expand first hextet for prefix checks
  const firstGroup = stripped.split(':')[0];
  if (firstGroup) {
    const val = parseInt(firstGroup, 16);
    if (!Number.isNaN(val)) {
      // fc00::/7 (Unique Local Addresses — includes fd00::/8)
      if ((val & 0xfe00) === 0xfc00) return true;
      // fe80::/10 (Link-local)
      if ((val & 0xffc0) === 0xfe80) return true;
      // fec0::/10 (Deprecated site-local)
      if ((val & 0xffc0) === 0xfec0) return true;
      // ff00::/8 (Multicast)
      if ((val & 0xff00) === 0xff00) return true;
      // 0100::/64 (Discard-Only)
      if (val === 0x0100) return true;
    }
  }

  // Handle all-zero expanded forms like 0:0:0:0:0:0:0:1 or 0:0:0:0:0:0:0:0
  const groups = stripped.split(':').filter(Boolean);
  if (groups.length > 0 && groups.every((g) => /^0+$/.test(g))) return true;
  if (
    groups.length === 8 &&
    groups.slice(0, 7).every((g) => /^0+$/.test(g)) &&
    /^0*1$/.test(groups[7])
  ) {
    return true;
  }

  return false;
}

/**
 * Synchronous syntactic validation of an HTTPS webhook URL against SSRF targets
 * (private IPv4, CGNAT 100.64/10, IPv6 loopback/ULA/link-local/IPv4-mapped, local hostnames).
 */
export function isSafePublicWebhookUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!host || LOCAL_HOST_SUFFIX.test(host)) return null;
    if (net.isIP(host) !== 0 && isPrivateOrReservedIp(host)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Resolves DNS for a syntactically safe webhook URL and rejects if ANY resolved IP
 * is private/reserved (guards against DNS rebinding and internal hostnames).
 */
export async function resolveAndVerifyPublicWebhookUrl(
  raw?: string,
  lookup: DnsLookupAll = (h) => dns.promises.lookup(h, { all: true })
): Promise<string | null> {
  const safeUrl = isSafePublicWebhookUrl(raw);
  if (!safeUrl) return null;
  const host = new URL(safeUrl).hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) !== 0) {
    return isPrivateOrReservedIp(host) ? null : safeUrl;
  }
  try {
    const addresses = await lookup(host);
    if (!addresses || addresses.length === 0) return null;
    if (addresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
      return null;
    }
    return safeUrl;
  } catch {
    return null;
  }
}

/** Computes HMAC-SHA256 webhook signature (`sha256=<hex>`). */
export function signWebhookPayload(body: string, secret: string): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex')}`;
}

/** Formats a prompt interrupt alert as a structured Slack Block Kit message. */
export function formatSlackAlert(item: {
  briefing: PersonalizedBriefing;
  record: UserDispatchRecord;
  isEscalation: boolean;
  profile: UserProfile;
}): Record<string, unknown> {
  const { briefing, record, isEscalation, profile } = item;
  const sev = briefing.event.globalSignificance;
  const emoji = sev >= 90 ? '🚨' : '⚠️';
  const tag = isEscalation ? 'MATERIAL ESCALATION (+≥15pt)' : 'PROMPT INTERRUPT';
  return {
    text: `${emoji} *[${tag}] ${briefing.event.headline}* (Severity: ${sev}/100)`,
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `${emoji} ${tag}: ${briefing.event.headline.slice(0, 140)}`,
        },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Severity:* ${sev}/100` },
          { type: 'mrkdwn', text: `*Track:* ${record.track}` },
          { type: 'mrkdwn', text: `*Profile:* ${profile.displayName ?? profile.id}` },
          { type: 'mrkdwn', text: `*Tier:* ${briefing.event.processingTier ?? 'Direct Wire'}` },
        ],
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Facts:* ${briefing.event.sections.event.slice(0, 500)}\n\n_Guardian Angel Intelligence · Objective only · No recommendations_`,
        },
      },
    ],
  };
}

/** Formats a prompt interrupt alert as a Discord Rich Embed. */
export function formatDiscordAlert(item: {
  briefing: PersonalizedBriefing;
  record: UserDispatchRecord;
  isEscalation: boolean;
  profile: UserProfile;
}): Record<string, unknown> {
  const { briefing, record, isEscalation, profile } = item;
  const sev = briefing.event.globalSignificance;
  const tag = isEscalation ? 'MATERIAL ESCALATION (+≥15pt)' : 'PROMPT INTERRUPT';
  return {
    embeds: [
      {
        title: `[${tag}] ${briefing.event.headline.slice(0, 240)}`,
        description: briefing.event.sections.event.slice(0, 1000),
        color: sev >= 90 ? 0xdc2626 : 0xd97706,
        fields: [
          { name: 'Severity', value: `${sev}/100`, inline: true },
          { name: 'Track', value: record.track, inline: true },
          { name: 'Profile', value: profile.displayName ?? profile.id, inline: true },
          { name: 'Authority Tier', value: briefing.event.sources[0]?.tier ?? 'Institutional Wire', inline: true },
        ],
        footer: {
          text: 'Guardian Angel Intelligence · Zero recommendations',
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

/** Formats a prompt interrupt alert as a Telegram Markdown message. */
export function formatTelegramAlert(item: {
  briefing: PersonalizedBriefing;
  record: UserDispatchRecord;
  isEscalation: boolean;
  profile: UserProfile;
}): string {
  const { briefing, record, isEscalation, profile } = item;
  const sev = briefing.event.globalSignificance;
  const tag = isEscalation ? 'MATERIAL ESCALATION' : 'PROMPT INTERRUPT';
  return (
    `🚨 *[${tag}]* (Severity: ${sev}/100)\n\n` +
    `*Headline:* ${briefing.event.headline}\n` +
    `*Profile:* ${profile.displayName ?? profile.id} (${record.track})\n\n` +
    `*Factual Event:* ${briefing.event.sections.event.slice(0, 700)}\n\n` +
    `_Guardian Angel · Objective Intelligence · No recommendations_`
  );
}

/**
 * Layer 4 · Delivery & Notification Router:
 * - Routes `prompt_interrupt` dispatches immediately across configured channels:
 *   (Generic HTTPS webhook, Slack incoming webhook, Discord webhook, Telegram bot).
 * - Holds `at_convenience` dispatches silently until the user's scheduled `convenience_window`.
 * - Never interrupts users for routine < 90 severity updates or suppressed duplicate clusters.
 * - Retries transient webhook failures (5xx/429/network) with exponential backoff and signs
 *   payloads with HMAC-SHA256 when `WEBHOOK_SIGNING_SECRET` is configured.
 */
function cleanSecret(val?: string): string {
  if (!val) return '';
  const trimmed = val.trim();
  if (!trimmed || trimmed.toLowerCase() === 'secret value') return '';
  return trimmed;
}

export class DeliveryNotifier {
  private readonly store?: ReceiptStore;
  private readonly memoryReceiptsByUser = new Map<string, NotifierDeliveryReceipt[]>();
  private readonly maxReceiptsPerUser = 200;
  private readonly fetchImpl: typeof fetch;
  private readonly dnsLookup: DnsLookupAll;
  private readonly retryDelaysMs: number[];

  constructor(
    store?: ReceiptStore,
    options?: {
      fetchImpl?: typeof fetch;
      dnsLookup?: DnsLookupAll;
      retryDelaysMs?: number[];
    }
  ) {
    this.store = store;
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.dnsLookup = options?.dnsLookup ?? ((h) => dns.promises.lookup(h, { all: true }));
    this.retryDelaysMs = options?.retryDelaysMs ?? [400, 1200];
  }

  public async routeDispatches(
    profile: UserProfile,
    emitted: Array<{
      briefing: PersonalizedBriefing;
      record: UserDispatchRecord;
      isEscalation: boolean;
    }>
  ): Promise<NotifierDeliveryReceipt[]> {
    const batchReceipts: NotifierDeliveryReceipt[] = [];

    // Resolve configured channels with strict SSRF & DNS rebinding protection
    const rawWebhookUrl = cleanSecret(process.env.PROMPT_INTERRUPT_WEBHOOK_URL);
    const webhookUrl = rawWebhookUrl
      ? await resolveAndVerifyPublicWebhookUrl(rawWebhookUrl, this.dnsLookup)
      : null;

    const rawSlackUrl = cleanSecret(process.env.SLACK_WEBHOOK_URL);
    const slackUrl = rawSlackUrl
      ? await resolveAndVerifyPublicWebhookUrl(rawSlackUrl, this.dnsLookup)
      : null;

    const rawDiscordUrl = cleanSecret(process.env.DISCORD_WEBHOOK_URL);
    const discordUrl = rawDiscordUrl
      ? await resolveAndVerifyPublicWebhookUrl(rawDiscordUrl, this.dnsLookup)
      : null;

    const tgToken = cleanSecret(process.env.TELEGRAM_BOT_TOKEN);
    const tgChatId = cleanSecret(process.env.TELEGRAM_CHAT_ID);
    const hasTelegram = Boolean(tgToken && tgChatId);

    for (const item of emitted) {
      const nowIso = new Date().toISOString();
      const receiptId = `rcpt-${crypto.randomBytes(5).toString('hex')}`;
      const { briefing, record, isEscalation } = item;

      if (record.deliveryLane === 'prompt_interrupt') {
        let externalChannelDispatched = false;

        // 1. Generic HTTPS Webhook
        if (webhookUrl) {
          const result = await this.postWebhookWithRetry(webhookUrl, receiptId, {
            event: isEscalation
              ? 'guardian_angel.material_escalation'
              : 'guardian_angel.prompt_interrupt',
            receipt_id: receiptId,
            user_id: profile.id,
            display_name: profile.displayName ?? profile.id,
            accession_id: record.accessionId,
            track: record.track,
            systemic_severity: briefing.event.globalSignificance,
            headline: briefing.event.headline,
            processing_tier: briefing.event.processingTier ?? 'Direct Verified Wire',
            delivered_at: nowIso,
          });

          batchReceipts.push({
            receiptId,
            userId: profile.id,
            accessionId: record.accessionId,
            deliveryLane: 'prompt_interrupt',
            track: record.track,
            channel: 'webhook',
            status: result.delivered ? 'delivered' : 'failed',
            timestamp: nowIso,
            detail: result.delivered
              ? `Prompt Interrupt ${isEscalation ? 'escalation ' : ''}dispatched via configured HTTPS webhook (attempt ${result.attempts}${result.signed ? ', HMAC-signed' : ''}).`
              : `Configured HTTPS webhook failed after ${result.attempts} attempt(s); alert preserved in SQLite Prompt Interrupt queue.`,
          });
          externalChannelDispatched = true;
        }

        // 2. Slack Webhook
        if (slackUrl) {
          const slackPayload = formatSlackAlert({ briefing, record, isEscalation, profile });
          const slackRes = await this.postWebhookWithRetry(slackUrl, receiptId, slackPayload);
          batchReceipts.push({
            receiptId: `slack-${receiptId}`,
            userId: profile.id,
            accessionId: record.accessionId,
            deliveryLane: 'prompt_interrupt',
            track: record.track,
            channel: 'slack',
            status: slackRes.delivered ? 'delivered' : 'failed',
            timestamp: nowIso,
            detail: slackRes.delivered
              ? `Prompt Interrupt delivered to Slack channel.`
              : `Slack delivery failed after ${slackRes.attempts} attempts.`,
          });
          externalChannelDispatched = true;
        }

        // 3. Discord Webhook
        if (discordUrl) {
          const discordPayload = formatDiscordAlert({ briefing, record, isEscalation, profile });
          const discordRes = await this.postWebhookWithRetry(discordUrl, receiptId, discordPayload);
          batchReceipts.push({
            receiptId: `discord-${receiptId}`,
            userId: profile.id,
            accessionId: record.accessionId,
            deliveryLane: 'prompt_interrupt',
            track: record.track,
            channel: 'discord',
            status: discordRes.delivered ? 'delivered' : 'failed',
            timestamp: nowIso,
            detail: discordRes.delivered
              ? `Prompt Interrupt delivered to Discord channel.`
              : `Discord delivery failed after ${discordRes.attempts} attempts.`,
          });
          externalChannelDispatched = true;
        }

        // 4. Telegram Bot
        if (hasTelegram) {
          const tgText = formatTelegramAlert({ briefing, record, isEscalation, profile });
          const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(tgToken)}/sendMessage`;
          const tgRes = await this.postWebhookWithRetry(tgUrl, receiptId, {
            chat_id: tgChatId,
            text: tgText,
            parse_mode: 'Markdown',
          });
          batchReceipts.push({
            receiptId: `tg-${receiptId}`,
            userId: profile.id,
            accessionId: record.accessionId,
            deliveryLane: 'prompt_interrupt',
            track: record.track,
            channel: 'telegram',
            status: tgRes.delivered ? 'delivered' : 'failed',
            timestamp: nowIso,
            detail: tgRes.delivered
              ? `Prompt Interrupt delivered to Telegram chat ${tgChatId}.`
              : `Telegram delivery failed after ${tgRes.attempts} attempts.`,
          });
          externalChannelDispatched = true;
        }

        // If no external integration was configured, record durable in-app delivery
        if (!externalChannelDispatched) {
          batchReceipts.push({
            receiptId,
            userId: profile.id,
            accessionId: record.accessionId,
            deliveryLane: 'prompt_interrupt',
            track: record.track,
            channel: 'in_app_interrupt',
            status: 'delivered',
            timestamp: nowIso,
            detail: `${isEscalation ? 'Material escalation (+>=15pts) ' : ''}Prompt Interrupt recorded for immediate briefing view.`,
          });
        }
      } else {
        batchReceipts.push({
          receiptId,
          userId: profile.id,
          accessionId: record.accessionId,
          deliveryLane: 'at_convenience',
          track: record.track,
          channel: 'convenience_queue',
          status: 'queued',
          timestamp: nowIso,
          detail: `Held silently for ${profile.convenienceWindow ?? '08:00'} ${profile.timezone ?? 'Asia/Karachi'} digest window.`,
        });
      }
    }

    if (batchReceipts.length > 0) {
      if (this.store) {
        this.store.recordDeliveryReceipts(batchReceipts, this.maxReceiptsPerUser);
      } else {
        for (const r of batchReceipts) {
          const list = this.memoryReceiptsByUser.get(r.userId) ?? [];
          list.unshift(r);
          if (list.length > this.maxReceiptsPerUser) {
            list.length = this.maxReceiptsPerUser;
          }
          this.memoryReceiptsByUser.set(r.userId, list);
        }
      }
    }

    return batchReceipts;
  }

  private async postWebhookWithRetry(
    url: string,
    receiptId: string,
    payload: Record<string, unknown>
  ): Promise<{ delivered: boolean; attempts: number; signed: boolean }> {
    const body = JSON.stringify(payload);
    const secret = cleanSecret(process.env.WEBHOOK_SIGNING_SECRET);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Guardian-Angel-Delivery': receiptId,
    };
    if (secret) {
      headers['X-Guardian-Angel-Signature'] = signWebhookPayload(body, secret);
    }

    const maxAttempts = 1 + this.retryDelaysMs.length;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await this.fetchImpl(url, {
          method: 'POST',
          headers,
          body,
          redirect: 'manual',
          signal: controller.signal,
        });
        if (res.ok) {
          return { delivered: true, attempts: attempt, signed: Boolean(secret) };
        }
        // Do not retry non-transient 4xx errors (except 429 Too Many Requests)
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          return { delivered: false, attempts: attempt, signed: Boolean(secret) };
        }
      } catch {
        // Network error or timeout — eligible for retry
      } finally {
        clearTimeout(timer);
      }

      const delay = this.retryDelaysMs[attempt - 1];
      if (typeof delay === 'number' && delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    return { delivered: false, attempts: maxAttempts, signed: Boolean(secret) };
  }

  public getRecentReceipts(userId?: string, limit = 25): NotifierDeliveryReceipt[] {
    if (this.store) {
      return this.store.getDeliveryReceipts(userId, limit);
    }
    if (userId) {
      return (this.memoryReceiptsByUser.get(userId) ?? []).slice(0, limit);
    }
    const all: NotifierDeliveryReceipt[] = [];
    for (const list of this.memoryReceiptsByUser.values()) {
      all.push(...list);
    }
    all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return all.slice(0, limit);
  }
}
