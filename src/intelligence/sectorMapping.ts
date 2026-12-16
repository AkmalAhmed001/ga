import { PersonaSector, PERSONA_SECTORS } from '../config/personas';
import { IntelligenceDomain, UserPriority } from './types';
import { matchesWholeKeyword } from './textMatch';

export interface SectorMatch {
  sector: PersonaSector;
  confidence: number;      // 0-1
  matchedKeywords: string[];
  matchedAssets: string[];
}

/**
 * Maps a UserPriority to the best-matching PersonaSector(s)
 * Uses keyword overlap, domain alignment, and asset overlap
 */
export function mapPriorityToSectors(
  priority: UserPriority,
  topN = 3
): SectorMatch[] {
  const matches: SectorMatch[] = [];

  const priorityText = `${priority.focusTitle} ${priority.exposureContext} ${priority.keywords.join(' ')}`;
  const priorityKeywords = new Set(priority.keywords.map((k: string) => k.toLowerCase()));

  for (const sector of Object.values(PERSONA_SECTORS)) {
    let score = 0;
    const matchedKeywords: string[] = [];
    const matchedAssets: string[] = [];

    // Keyword overlap (primary signal)
    for (const kw of sector.keywords) {
      const kwLower = kw.toLowerCase();
      if (
        priorityKeywords.has(kwLower) ||
        matchesWholeKeyword(priorityText, kwLower, { allowSimplePlural: true })
      ) {
        score += 2;
        matchedKeywords.push(kw);
      }
    }

    // Domain alignment
    const domainMap: Record<string, string[]> = {
      'rates': [IntelligenceDomain.GLOBAL_ECONOMICS],
      'fx': [IntelligenceDomain.GLOBAL_ECONOMICS],
      'equities': [IntelligenceDomain.FINANCIAL_MARKETS],
      'credit': [IntelligenceDomain.FINANCIAL_MARKETS],
      'commodities': [IntelligenceDomain.GLOBAL_ECONOMICS],
      'crypto': [IntelligenceDomain.FINANCIAL_MARKETS],
      'geopolitics': [IntelligenceDomain.GEOPOLITICS],
      'shipping': [IntelligenceDomain.GLOBAL_ECONOMICS],
      'trade': [IntelligenceDomain.GEOPOLITICS],
      'regulatory': [IntelligenceDomain.GLOBAL_ECONOMICS],
    };

    const priorityDomain = (priority.domain === IntelligenceDomain.FINANCIAL_MARKETS ? 'equities' :
                           priority.domain === IntelligenceDomain.GLOBAL_ECONOMICS ? 'rates' : 'geopolitics');

    if (domainMap[sector.domain]?.includes(priority.domain)) {
      score += 3;
    } else if (sector.domain === priorityDomain) {
      score += 2;
    }

    // Asset overlap (from sector.assets)
    for (const asset of sector.assets) {
      const assetCompact = asset.toLowerCase().replace('/', '');
      if (
        matchesWholeKeyword(priorityText, asset) ||
        (assetCompact !== asset.toLowerCase() && matchesWholeKeyword(priorityText, assetCompact))
      ) {
        score += 1.5;
        matchedAssets.push(asset);
      }
    }

    // Exposure context word-boundary overlap
    const exposureWords = priority.exposureContext
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w: string) => w.length > 4);
    for (const word of exposureWords) {
      if (matchesWholeKeyword(sector.exposureContext, word, { allowSimplePlural: true })) {
        score += 0.5;
      }
    }

    if (score > 0) {
      matches.push({
        sector,
        confidence: Math.min(1, score / 10),
        matchedKeywords,
        matchedAssets,
      });
    }
  }

  return matches
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, topN);
}

/**
 * Gets all sectors for a user profile (3 priorities → up to 9 sectors, deduplicated)
 */
export function getProfileSectors(profile: { priorities: UserPriority[] }): PersonaSector[] {
  const sectorMap = new Map<string, SectorMatch>();

  for (const priority of profile.priorities) {
    const matches = mapPriorityToSectors(priority, 2);
    for (const match of matches) {
      const existing = sectorMap.get(match.sector.id);
      if (!existing || match.confidence > existing.confidence) {
        sectorMap.set(match.sector.id, match);
      }
    }
  }

  return Array.from(sectorMap.values()).map((m) => m.sector);
}

/**
 * Reverse mapping: sector → priorities that map to it
 * Useful for "which of my priorities triggered this alert?"
 */
export function getPrioritiesForSector(
  sectorId: string,
  priorities: UserPriority[]
): Array<{ priority: UserPriority; match: SectorMatch }> {
  const results: Array<{ priority: UserPriority; match: SectorMatch }> = [];

  for (const priority of priorities) {
    const matches = mapPriorityToSectors(priority, 5);
    const sectorMatch = matches.find(m => m.sector.id === sectorId);
    if (sectorMatch) {
      results.push({ priority, match: sectorMatch });
    }
  }

  return results.sort((a, b) => b.match.confidence - a.match.confidence);
}

/**
 * For a given event, which of user's sectors does it touch?
 * Returns sectors with relevance scores
 */
export function getEventSectorRelevance(
  event: { headline: string; keywords: string[]; sections?: { event?: string } },
  userSectors: PersonaSector[]
): Array<{ sector: PersonaSector; relevance: number; matchedTerms: string[] }> {
  const eventText = `${event.headline} ${event.sections?.event ?? ''} ${event.keywords.join(' ')}`;
  const results = [];

  for (const sector of userSectors) {
    const matchedTerms: string[] = [];
    let relevance = 0;

    for (const kw of sector.keywords) {
      if (matchesWholeKeyword(eventText, kw, { allowSimplePlural: true })) {
        relevance += 2;
        matchedTerms.push(kw);
      }
    }

    for (const asset of sector.assets) {
      const assetClean = asset.toLowerCase().replace(/[\/\.\-]/g, '');
      if (
        matchesWholeKeyword(eventText, asset) ||
        (assetClean.length >= 2 && assetClean !== asset.toLowerCase() && matchesWholeKeyword(eventText, assetClean))
      ) {
        relevance += 3;
        matchedTerms.push(asset);
      }
    }

    if (relevance > 0) {
      results.push({ sector, relevance: Math.min(100, relevance * 5), matchedTerms });
    }
  }

  return results.sort((a, b) => b.relevance - a.relevance);
}

export const SECTOR_DOMAIN_MAP: Record<string, string> = {
  'us_rates': 'GLOBAL_ECONOMICS',
  'eu_rates': 'GLOBAL_ECONOMICS',
  'jp_rates': 'GLOBAL_ECONOMICS',
  'uk_rates': 'GLOBAL_ECONOMICS',
  'em_rates': 'GLOBAL_ECONOMICS',
  'pk_rates': 'GLOBAL_ECONOMICS',
  'g10_fx': 'GLOBAL_ECONOMICS',
  'em_fx': 'GLOBAL_ECONOMICS',
  'us_tech': 'FINANCIAL_MARKETS',
  'us_banks': 'FINANCIAL_MARKETS',
  'eu_equities': 'FINANCIAL_MARKETS',
  'pk_equities': 'FINANCIAL_MARKETS',
  'china_tech': 'FINANCIAL_MARKETS',
  'ig_credit': 'FINANCIAL_MARKETS',
  'em_credit': 'FINANCIAL_MARKETS',
  'crude_oil': 'GLOBAL_ECONOMICS',
  'nat_gas': 'GLOBAL_ECONOMICS',
  'metals_mining': 'GLOBAL_ECONOMICS',
  'agri_softs': 'GLOBAL_ECONOMICS',
  'pk_commodities': 'GLOBAL_ECONOMICS',
  'crypto_majors': 'FINANCIAL_MARKETS',
  'g20_geopolitics': 'GEOPOLITICS',
  'me_geopolitics': 'GEOPOLITICS',
  'pk_geopolitics': 'GEOPOLITICS',
  'shipping_logistics': 'GLOBAL_ECONOMICS',
  'trade_policy': 'GEOPOLITICS',
  'regulatory_policy': 'GLOBAL_ECONOMICS',
  'pk_logistics': 'GLOBAL_ECONOMICS',
  'pk_real_estate': 'FINANCIAL_MARKETS',
};