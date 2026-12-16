import { MarketContextSnapshot } from '../intelligence/types';

interface MarketContextStripProps {
  market: MarketContextSnapshot | null;
  activeFilterTerm: string;
  onSelectFilterTerm: (term: string) => void;
}

function formatPrice(val: number): string {
  if (val >= 1000) {
    return `$${val.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatUtcShort(iso: string | null): string {
  if (!iso) return 'Syncing';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Syncing';
  return `${d.toISOString().slice(11, 16)} UTC`;
}

export function MarketContextStrip({
  market,
  activeFilterTerm,
  onSelectFilterTerm,
}: MarketContextStripProps) {
  const isLoading = !market || (market.fx.length === 0 && market.crypto.length === 0 && !market.updatedAt);

  if (isLoading) {
    return (
      <section
        aria-label="Macro and cryptocurrency market context"
        className="mb-6 bg-white border border-[#E2DDD5] rounded-md px-5 py-3.5"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="h-4 w-48 bg-[#EFECE5] rounded" />
          <div className="h-4 w-24 bg-[#EFECE5] rounded" />
        </div>
      </section>
    );
  }

  const handleToggleTerm = (term: string) => {
    if (activeFilterTerm.toLowerCase() === term.toLowerCase()) {
      onSelectFilterTerm('');
    } else {
      onSelectFilterTerm(term);
    }
  };

  return (
    <section
      aria-label="Macro and cryptocurrency market context"
      className="mb-6 bg-white border border-[#E2DDD5] rounded-md px-5 py-3.5"
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] font-mono tabular-nums">
          <span className="text-[#78716C] font-sans font-medium text-[11px] tracking-wide uppercase">
            Market Context
          </span>

          {/* Live ECB / Frankfurter FX Crosses */}
          {market.fx.slice(0, 3).map((fx) => {
            const filterKey = fx.pair.includes('JPY')
              ? 'japan'
              : fx.pair.includes('EUR')
                ? 'euro'
                : 'dollar';
            const isSelected = activeFilterTerm.toLowerCase() === filterKey;
            return (
              <button
                key={fx.pair}
                type="button"
                onClick={() => handleToggleTerm(filterKey)}
                title={`Filter dispatches related to ${fx.pair}`}
                className={`inline-flex items-baseline gap-1.5 py-0.5 border-b transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#1B3B6F] text-[#1B3B6F]'
                    : 'border-transparent text-[#181715] hover:border-[#C7C0B5]'
                }`}
              >
                <span className="text-[#57534E]">{fx.pair}</span>
                <span className="font-semibold">{fx.rate}</span>
              </button>
            );
          })}

          {market.fx.length > 0 && market.crypto.length > 0 && (
            <span aria-hidden="true" className="text-[#D6D0C6]">
              /
            </span>
          )}

          {/* Live CoinGecko / Coinbase Crypto Quotes */}
          {market.crypto.map((coin) => {
            const filterKey = coin.symbol === 'BTC' ? 'bitcoin' : 'crypto';
            const isSelected = activeFilterTerm.toLowerCase() === filterKey;
            const delta = coin.change24hPct;
            const deltaClass =
              delta === null
                ? 'text-[#78716C]'
                : delta >= 0
                  ? 'text-[#1D5B3F]'
                  : 'text-[#9B1C1C]';

            return (
              <button
                key={coin.symbol}
                type="button"
                onClick={() => handleToggleTerm(filterKey)}
                title={`Filter dispatches related to ${coin.name}`}
                className={`inline-flex items-baseline gap-1.5 py-0.5 border-b transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#1B3B6F] text-[#1B3B6F]'
                    : 'border-transparent text-[#181715] hover:border-[#C7C0B5]'
                }`}
              >
                <span className="text-[#57534E]">{coin.symbol}</span>
                <span className="font-semibold">{formatPrice(coin.priceUsd)}</span>
                {delta !== null && (
                  <span className={deltaClass}>
                    {delta >= 0 ? `+${delta.toFixed(1)}%` : `${delta.toFixed(1)}%`}
                  </span>
                )}
              </button>
            );
          })}

          {/* Live US Equities, VIX, DXY & FRED Treasury Yields */}
          {market.equities && market.equities.length > 0 && (
            <>
              <span aria-hidden="true" className="text-[#D6D0C6]">
                /
              </span>
              {market.equities
                .filter((eq) => ['SPX', 'NDX', 'NVDA', 'VIX', 'US10Y', 'REAL10Y', 'DXY'].includes(eq.symbol))
                .map((eq) => {
                  const isYield = eq.symbol === 'US10Y' || eq.symbol === 'REAL10Y';
                  const isIndex = eq.symbol === 'SPX' || eq.symbol === 'NDX' || eq.symbol === 'VIX' || eq.symbol === 'DXY';
                  const formattedVal = isYield
                    ? `${eq.priceUsd.toFixed(2)}%`
                    : isIndex
                      ? eq.priceUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })
                      : formatPrice(eq.priceUsd);
                  const delta = eq.change24hPct;
                  const deltaClass =
                    delta === null
                      ? 'text-[#78716C]'
                      : delta >= 0
                        ? 'text-[#1D5B3F]'
                        : 'text-[#9B1C1C]';
                  const filterKey = eq.symbol === 'NVDA' ? 'nvidia' : isYield ? 'yield' : eq.symbol.toLowerCase();
                  const isSelected = activeFilterTerm.toLowerCase() === filterKey;
                  return (
                    <button
                      key={eq.symbol}
                      type="button"
                      onClick={() => handleToggleTerm(filterKey)}
                      title={`Filter dispatches related to ${eq.name} (${eq.source})`}
                      className={`inline-flex items-baseline gap-1 py-0.5 border-b transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#1B3B6F] text-[#1B3B6F]'
                          : 'border-transparent text-[#181715] hover:border-[#C7C0B5]'
                      }`}
                    >
                      <span className="text-[#57534E]">{eq.symbol}</span>
                      <span className="font-semibold">{formattedVal}</span>
                      {!isYield && delta !== null && (
                        <span className={deltaClass}>
                          {delta >= 0 ? `+${delta.toFixed(1)}%` : `${delta.toFixed(1)}%`}
                        </span>
                      )}
                    </button>
                  );
                })}
            </>
          )}

          {/* Live Commodities (Gold, Brent, Copper) */}
          {market.commodities && market.commodities.length > 0 && (
            <>
              <span aria-hidden="true" className="text-[#D6D0C6]">
                /
              </span>
              {market.commodities
                .filter((cmd) => ['XAU', 'BRENT', 'COPPER'].includes(cmd.symbol) && cmd.priceUsd !== null)
                .map((cmd) => {
                  const delta = cmd.change24hPct;
                  const deltaClass =
                    delta === null
                      ? 'text-[#78716C]'
                      : delta >= 0
                        ? 'text-[#1D5B3F]'
                        : 'text-[#9B1C1C]';
                  const filterKey = cmd.symbol === 'XAU' ? 'gold' : cmd.symbol === 'BRENT' ? 'crude' : 'copper';
                  const isSelected = activeFilterTerm.toLowerCase() === filterKey;
                  return (
                    <button
                      key={cmd.symbol}
                      type="button"
                      onClick={() => handleToggleTerm(filterKey)}
                      title={`Filter dispatches related to ${cmd.name}`}
                      className={`inline-flex items-baseline gap-1 py-0.5 border-b transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#1B3B6F] text-[#1B3B6F]'
                          : 'border-transparent text-[#181715] hover:border-[#C7C0B5]'
                      }`}
                    >
                      <span className="text-[#57534E]">{cmd.symbol}</span>
                      <span className="font-semibold">{formatPrice(cmd.priceUsd!)}</span>
                      {delta !== null && (
                        <span className={deltaClass}>
                          {delta >= 0 ? `+${delta.toFixed(1)}%` : `${delta.toFixed(1)}%`}
                        </span>
                      )}
                    </button>
                  );
                })}
            </>
          )}

          {/* Sentiment Index */}
          {market.sentiment && (
            <>
              <span aria-hidden="true" className="text-[#D6D0C6]">
                /
              </span>
              <span className="inline-flex items-baseline gap-1.5 text-[#181715]">
                <span className="text-[#57534E]">Sentiment</span>
                <span className="font-semibold">{market.sentiment.value}/100</span>
                <span className="text-[#57534E] font-sans">
                  ({market.sentiment.classification})
                </span>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono text-[#78716C] tabular-nums shrink-0">
          {activeFilterTerm && (
            <button
              type="button"
              onClick={() => onSelectFilterTerm('')}
              className="text-[#1B3B6F] hover:underline font-sans font-medium cursor-pointer"
            >
              Clear filter
            </button>
          )}
          <span>Cross-Asset Live · {formatUtcShort(market.updatedAt)}</span>
        </div>
      </div>
    </section>
  );
}
