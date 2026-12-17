import { useMemo, useState } from 'react';
import { Target, AlertTriangle, TrendingUp, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  CentralPoolEvent,
  RippleAlert,
  PersonaSector,
  OpportunityAlert,
} from '../intelligence/types';
import { PERSONA_SECTORS } from '../config/personas';

interface TransmissionMapProps {
  poolEvents: CentralPoolEvent[];
  userSectors: PersonaSector[];
  rippleAlerts: RippleAlert[];
  opportunityAlerts: OpportunityAlert[];
  selectedEventId: string | null;
  onSelectEvent: (eventId: string) => void;
  onClose: () => void;
}

const SECTOR_COLORS: Record<string, string> = {
  rates: '#1B3B6F',
  fx: '#1D5B3F',
  equities: '#9B1C1C',
  credit: '#7C2D12',
  commodities: '#92400E',
  crypto: '#5B21B6',
  geopolitics: '#991B1B',
  shipping: '#0F766E',
  trade: '#4338CA',
  regulatory: '#374151',
};

const SECTOR_ICONS: Record<string, string> = {
  rates: '🏦',
  fx: '💱',
  equities: '📈',
  credit: '📊',
  commodities: '⛽',
  crypto: '₿',
  geopolitics: '🌍',
  shipping: '🚢',
  trade: '📦',
  regulatory: '⚖️',
};

const ALERT_TYPE_STYLE: Record<'risk' | 'opportunity', { bg: string; border: string; text: string; icon: string }> = {
  risk: { bg: '#FEF2F2', border: '#FCA5A5', text: '#9B1C1C', icon: '⚠' },
  opportunity: { bg: '#F0FDF4', border: '#86EFAC', text: '#166534', icon: '✦' },
};

function resolveSectorInfo(sectorId: string): { id: string; label: string; domain: string } {
  const found = PERSONA_SECTORS[sectorId];
  return found
    ? { id: found.id, label: found.label, domain: found.domain }
    : { id: sectorId, label: sectorId, domain: sectorId };
}

function formatLag(hours: number): string {
  if (hours < 24) return `${hours}h`;
  if (hours < 168) return `${Math.round(hours / 24)}d`;
  return `${Math.round(hours / 168)}w`;
}

function formatConfidence(conf: number): string {
  return `${Math.round(conf * 100)}%`;
}

export function TransmissionMap({
  poolEvents,
  userSectors,
  rippleAlerts,
  opportunityAlerts,
  selectedEventId,
  onSelectEvent,
  onClose,
}: TransmissionMapProps) {
  const [viewMode, setViewMode] = useState<'ripple' | 'opportunity' | 'all'>('ripple');
  const [selectedAlert, setSelectedAlert] = useState<RippleAlert | OpportunityAlert | null>(null);

  const eventMap = useMemo(() => new Map(poolEvents.map(e => [e.id, e])), [poolEvents]);

  const userDomainSet = useMemo(() => new Set<string>(userSectors.map((s) => s.domain)), [userSectors]);

  const relevantRippleAlerts = useMemo(() => {
    if (viewMode === 'opportunity') return [];
    if (!selectedEventId) return rippleAlerts;
    const selectedEvent = poolEvents.find((e) => e.id === selectedEventId);
    return rippleAlerts.filter((alert) => {
      if (alert.sourceEventId && alert.sourceEventId === selectedEventId) return true;
      if (alert.sourceAccession && selectedEvent?.accessionCode && alert.sourceAccession === selectedEvent.accessionCode) {
        return true;
      }
      if (!selectedEvent) return false;
      const targetInfo = resolveSectorInfo(alert.targetSector);
      const selectedDomain = selectedEvent.canonicalDomain;
      return targetInfo.domain === selectedDomain;
    });
  }, [rippleAlerts, viewMode, selectedEventId, poolEvents]);

  const relevantOpportunityAlerts = useMemo(() => {
    if (viewMode === 'ripple') return [];
    return opportunityAlerts;
  }, [opportunityAlerts, viewMode]);

  const allSectors = useMemo(() => {
    const domainLabels: Record<string, string> = {
      rates: 'Rates',
      fx: 'FX',
      equities: 'Equities',
      credit: 'Credit',
      commodities: 'Commodities',
      crypto: 'Crypto',
      geopolitics: 'Geopolitics',
      shipping: 'Shipping',
      trade: 'Trade',
      regulatory: 'Regulatory',
    };
    return Object.entries(domainLabels).map(([id, label]) => ({ id, label }));
  }, []);

  const buildGraphData = () => {
    const nodes: Array<{ id: string; label: string; type: 'sector' | 'event'; event?: CentralPoolEvent }> = [];
    const edges: Array<{ from: string; to: string; label: string; degree: number; confidence: number; alertType: 'risk' | 'opportunity' }> = [];

    // Add transmission-graph domain nodes
    for (const sector of allSectors) {
      nodes.push({
        id: sector.id,
        label: sector.label,
        type: 'sector',
      });
    }

    // Add ripple edges
    for (const alert of relevantRippleAlerts) {
      for (let i = 0; i < alert.path.length - 1; i++) {
        edges.push({
          from: alert.path[i],
          to: alert.path[i + 1],
          label: `${alert.path[i]} → ${alert.path[i + 1]}`,
          degree: alert.degree,
          confidence: alert.confidence,
          alertType: alert.alertType,
        });
      }
      // Connect event to first sector in path
      if (selectedEventId) {
        edges.push({
          from: selectedEventId,
          to: alert.path[0],
          label: `Event → ${alert.path[0]}`,
          degree: 1,
          confidence: 1,
          alertType: alert.alertType,
        });
      }
    }

    return { nodes, edges };
  };

  const { nodes, edges } = useMemo(buildGraphData, [relevantRippleAlerts, selectedEventId, allSectors]);

  if (nodes.length === 0 && relevantRippleAlerts.length === 0 && relevantOpportunityAlerts.length === 0) {
    return (
      <div className="bg-white border border-[#E2DDD5] rounded-md p-12 text-center">
        <div className="text-4xl mb-4">{viewMode === 'ripple' ? '🔗' : viewMode === 'opportunity' ? '✦' : '📊'}</div>
        <h3 className="font-editorial text-xl text-[#181715] mb-2">
          {viewMode === 'ripple' ? 'No Ripple Alerts' : viewMode === 'opportunity' ? 'No Opportunity Alerts' : 'No Alerts'}
        </h3>
        <p className="text-[#57534E]">
          {viewMode === 'ripple'
            ? 'No cross-sector transmission paths detected for current events.'
            : viewMode === 'opportunity'
              ? 'No positive signal patterns detected for your sectors.'
              : 'No alerts to display.'}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#E2DDD5] rounded-md overflow-hidden h-[600px] flex flex-col">
      {/* Header */}
      <div className="border-b border-[#E2DDD5] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="p-2 text-[#57534E] hover:text-[#181715] hover:bg-[#EFECE5] rounded-md transition-colors"
            aria-label="Close Transmission Map"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="font-editorial text-lg font-medium text-[#181715]">Transmission Map</h2>
            <p className="text-xs text-[#57534E]">
              {viewMode === 'ripple'
                ? `${relevantRippleAlerts.length} ripple path${relevantRippleAlerts.length !== 1 ? 's' : ''} detected`
                : viewMode === 'opportunity'
                  ? `${relevantOpportunityAlerts.length} opportunity signal${relevantOpportunityAlerts.length !== 1 ? 's' : ''}`
                  : `${relevantRippleAlerts.length + relevantOpportunityAlerts.length} alerts`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(['ripple', 'opportunity', 'all'] as const).map(mode => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                viewMode === mode
                  ? 'bg-[#1B3B6F] text-white'
                  : 'bg-[#EFECE5] text-[#57534E] hover:bg-[#E2DDD5]'
              }`}
            >
              {mode === 'ripple' ? '🔗 Ripple' : mode === 'opportunity' ? '✦ Opportunity' : '📊 All'}
            </button>
          ))}
        </div>
      </div>

      {/* Graph Visualization */}
      <div className="flex-1 overflow-auto p-4 relative">
        {/* Simple force-directed style layout using CSS Grid */}
        <div className="relative min-h-[500px]">
          {/* Sector nodes in a circle */}
          <div className="relative w-full h-[450px]">
            {nodes
              .filter(n => n.type === 'sector')
              .map((node, index) => {
                const angle = (index / nodes.filter(n => n.type === 'sector').length) * 2 * Math.PI - Math.PI / 2;
                const radius = 180;
                const cx = 320;
                const cy = 225;
                const x = cx + radius * Math.cos(angle);
                const y = cy + radius * Math.sin(angle);
                const isUserSector = userDomainSet.has(node.id);
                const sectorColor = SECTOR_COLORS[node.id] || '#6B7280';

                return (
                  <div
                    key={node.id}
                    className="absolute flex flex-col items-center transition-all duration-300 z-10"
                    style={{ left: x - 40, top: y - 40 }}
                  >
                    <div
                      className={`w-20 h-20 rounded-full flex items-center justify-center text-2xl font-medium border-2 transition-all duration-300 cursor-pointer ${
                        isUserSector ? 'ring-2 ring-offset-2' : ''
                      }`}
                      style={{
                        backgroundColor: `${sectorColor}15`,
                        borderColor: sectorColor,
                        color: sectorColor,
                        boxShadow: isUserSector ? `0 0 0 3px ${sectorColor}40` : 'none',
                      }}
                      title={node.label}
                    >
                      {SECTOR_ICONS[node.id] || '📍'}
                    </div>
                    <div className="mt-1.5 text-[10px] font-medium text-center text-[#181715] max-w-[80px] truncate">
                      {node.label}
                    </div>
                    {isUserSector && (
                      <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[9px] font-mono text-[#1B3B6F] bg-white px-1.5 py-0.5 rounded border border-[#1B3B6F]/30 whitespace-nowrap">
                        YOUR SECTOR
                      </div>
                    )}
                  </div>
                );
              })}

            {/* Edges rendered inside proper SVG layer */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              width="640"
              height="450"
            >
              {edges.map((edge, index) => {
                const sectorNodes = nodes.filter(n => n.type === 'sector');
                const fromIdx = sectorNodes.findIndex(n => n.id === edge.from);
                const toIdx = sectorNodes.findIndex(n => n.id === edge.to);
                if (fromIdx === -1 || toIdx === -1) return null;

                const angle1 = (fromIdx / sectorNodes.length) * 2 * Math.PI - Math.PI / 2;
                const angle2 = (toIdx / sectorNodes.length) * 2 * Math.PI - Math.PI / 2;

                const radius = 180;
                const cx = 320;
                const cy = 225;

                const x1 = cx + radius * Math.cos(angle1);
                const y1 = cy + radius * Math.sin(angle1);
                const x2 = cx + radius * Math.cos(angle2);
                const y2 = cy + radius * Math.sin(angle2);

                const midX = (x1 + x2) / 2;
                const midY = (y1 + y2) / 2;

                const alertStyle = ALERT_TYPE_STYLE[edge.alertType];

                return (
                  <g key={`${edge.from}-${edge.to}-${index}`}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={alertStyle.border}
                      strokeWidth={2}
                      strokeDasharray="5,5"
                      opacity={0.75}
                    />
                    <circle cx={x2} cy={y2} r={4} fill={alertStyle.text} opacity={0.8} />
                    <text
                      x={midX}
                      y={midY - 8}
                      textAnchor="middle"
                      fontSize="9"
                      fill={alertStyle.text}
                      fontWeight="500"
                      className="font-mono"
                    >
                      Deg {edge.degree} · {formatConfidence(edge.confidence)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Selected Alert Detail Panel */}
        {selectedAlert && (() => {
          const isRipple = 'path' in selectedAlert;
          const alertStyle = ALERT_TYPE_STYLE[isRipple ? selectedAlert.alertType : 'opportunity'];
          const targetLabel = isRipple
            ? resolveSectorInfo(selectedAlert.targetSector).label
            : resolveSectorInfo(selectedAlert.sector).label;
          return (
          <div className="absolute bottom-4 left-4 right-4 max-w-2xl mx-auto z-20">
            <div
              className="border rounded-lg p-4 shadow-lg"
              style={{ backgroundColor: alertStyle.bg, borderColor: alertStyle.border }}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-lg">{isRipple ? '🔗' : '✦'}</span>
                    <span className="font-mono text-xs font-semibold text-[#181715]">
                      {isRipple
                        ? `Ripple Alert · Degree ${selectedAlert.degree} · ${formatConfidence(selectedAlert.confidence)}`
                        : `Opportunity Alert · ${selectedAlert.opportunityType.replace('_', ' ').toUpperCase()} · ${formatConfidence(selectedAlert.confidence)}`}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded text-[10px] font-mono font-medium border"
                      style={{
                        color: alertStyle.text,
                        backgroundColor: '#FFFFFF',
                        borderColor: alertStyle.border,
                      }}
                    >
                      {isRipple ? selectedAlert.alertType.toUpperCase() : 'OPPORTUNITY'}
                    </span>
                  </div>

                  <p className="text-sm text-[#292524] mb-2">{isRipple ? selectedAlert.mechanism : selectedAlert.description}</p>

                  <div className="flex flex-wrap gap-4 text-[11px] font-mono text-[#57534E]">
                    <span>{isRipple ? `Lag: ${formatLag(selectedAlert.estimatedLagHours)}` : `Horizon: ${selectedAlert.timeHorizon}`}</span>
                    <span>Target: {targetLabel}</span>
                    {isRipple && selectedAlert.path && <span>Path: {selectedAlert.path.join(' → ')}</span>}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedAlert(null)}
                  className="p-1 text-[#57534E] hover:text-[#181715] shrink-0"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
          );
        })()}

        {/* Alert List Sidebar */}
        <div className="absolute right-4 top-4 bottom-4 w-80 max-h-[500px] overflow-y-auto bg-white/95 backdrop-blur border border-[#E2DDD5] rounded-lg p-3 shadow-lg">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#E2DDD5]">
            <h4 className="font-editorial text-sm font-medium text-[#181715]">
              {viewMode === 'ripple' ? 'Ripple Alerts' : viewMode === 'opportunity' ? 'Opportunity Alerts' : 'All Alerts'}
            </h4>
            <span className="text-[10px] font-mono text-[#57534E] bg-[#EFECE5] px-2 py-0.5 rounded">
              {viewMode === 'ripple' ? relevantRippleAlerts.length : relevantOpportunityAlerts.length}
            </span>
          </div>

          <div className="space-y-2 max-h-[400px] overflow-y-auto">
            {viewMode === 'ripple' || viewMode === 'all' ? (
              relevantRippleAlerts.map(alert => {
                const targetInfo = resolveSectorInfo(alert.targetSector);
                return (
                <button
                  key={`ripple-${targetInfo.id}-${alert.degree}`}
                  onClick={() => setSelectedAlert(alert)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    selectedAlert === alert
                      ? 'bg-[#FEF3C7] border-[#F59E0B]'
                      : 'bg-[#FBF9F5] border-[#E2DDD5] hover:bg-white hover:border-[#C7C0B5]'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] font-mono text-[#9B1C1C] bg-[#FEF2F2] px-1.5 py-0.5 rounded">RISK</span>
                    <span className="text-[10px] font-mono text-[#57534E]">Deg {alert.degree}</span>
                    <span className="text-[10px] font-mono text-[#1B3B6F]">{formatConfidence(alert.confidence)}</span>
                  </div>
                  <p className="text-[11px] font-medium text-[#181715] mb-1 truncate">{targetInfo.label}</p>
                  <p className="text-[10px] text-[#57534E] truncate">{alert.mechanism.slice(0, 80)}...</p>
                  <div className="mt-1 flex items-center gap-2 text-[10px] font-mono text-[#78716C]">
                    <span>⏱ {formatLag(alert.estimatedLagHours)}</span>
                    <span>→</span>
                    <span>{alert.path.slice(-1)[0]}</span>
                  </div>
                </button>
                );
              })
            ) : null}

            {viewMode === 'opportunity' || viewMode === 'all' ? (
              relevantOpportunityAlerts.map(alert => {
                const sectorInfo = resolveSectorInfo(alert.sector);
                return (
                <button
                  key={`opportunity-${sectorInfo.id}-${alert.opportunityType}`}
                  onClick={() => setSelectedAlert(alert)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    selectedAlert === alert
                      ? 'bg-[#ECFDF5] border-[#10B981]'
                      : 'bg-[#FBF9F5] border-[#E2DDD5] hover:bg-white hover:border-[#C7C0B5]'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] font-mono text-[#166534] bg-[#D1FAE5] px-1.5 py-0.5 rounded">OPP</span>
                    <span className="text-[10px] font-mono text-[#166534]">{formatConfidence(alert.confidence)}</span>
                    <span className="text-[10px] font-mono text-[#57534E]">{alert.timeHorizon}</span>
                  </div>
                  <p className="text-[11px] font-medium text-[#181715] mb-1 truncate">{sectorInfo.label}</p>
                  <p className="text-[10px] text-[#57534E] truncate">{alert.description.slice(0, 80)}...</p>
                  <div className="mt-1 text-[10px] font-mono text-[#78716C]">
                    {alert.opportunityType.replace('_', ' ').toUpperCase()}
                  </div>
                </button>
                );
              })
            ) : null}

            {(relevantRippleAlerts.length === 0 && viewMode !== 'opportunity') ||
             (relevantOpportunityAlerts.length === 0 && viewMode !== 'ripple') ? (
              <div className="text-center py-8 text-[#57534E] text-sm">
                {viewMode === 'ripple' ? 'No ripple paths detected' : 'No opportunity signals detected'}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}