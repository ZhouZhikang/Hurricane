import type { ActivityEvent, OrgNode } from '../types';
import { EventGlyph } from './ui';
import { relativeTime } from '../lib/format';

export function EventFeed({
  events,
  nodes,
  limit = 8,
  showHeader = true,
}: {
  events: ActivityEvent[];
  nodes: OrgNode[];
  limit?: number;
  showHeader?: boolean;
}) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const visible = [...events].reverse().slice(0, limit);
  return (
    <div className="event-feed">
      {showHeader ? (
        <div className="section-title-row">
          <div>
            <h3>最近汇报</h3>
          </div>
          <span className="live-label">
            <span className="live-dot" />
            实时
          </span>
        </div>
      ) : null}
      {visible.length === 0 ? (
        <div className="feed-empty">还没有动态，发起目标后会显示在这里。</div>
      ) : (
        <ol className="feed-list">
          {visible.map((event) => {
            const actor = event.actorId ? nodeById.get(event.actorId) : null;
            return (
              <li key={event.id} className={`feed-item feed-${event.kind}`}>
                <span className="feed-glyph">
                  <EventGlyph kind={event.kind} size={15} />
                </span>
                <div className="feed-main">
                  <p>{event.message}</p>
                  <div className="feed-meta">
                    <span>{actor ? actor.name : '系统'}</span>
                    <span className="feed-dot">·</span>
                    <time dateTime={event.at}>{relativeTime(event.at)}</time>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
