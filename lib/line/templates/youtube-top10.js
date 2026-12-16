// "YouTube Top 10" card: the bot's answer to top10 (sandbox design A: a plain ranked list, no
// thumbnails). A reply, not a notification, so it is not in the event registry (index.js).

import { colors } from '../tokens.js';
import { flexCard } from '../components/bubble.js';
import { divider } from '../components/schedule.js';
import { NotificationRuleError } from '../errors.js';
import { formatShortDay } from '../util/date.js';
import { assertActionUrl, resolveActionUrl } from '../util/url.js';
import { reportQuery } from '../../reports/range.js';

const MAX_VIDEOS = 10;
const TITLE_LINES = 2;
const RANK_WIDTH = '24px';
const VIEWS_WIDTH = '68px'; // fits "1,254,300" at size xs
const number = new Intl.NumberFormat('en-US');

function row({ title, views, url }, index) {
  const rank = index + 1;
  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'md',
    margin: index ? 'md' : 'none',
    action: { type: 'uri', label: 'Open video', uri: assertActionUrl(url) },
    contents: [
      {
        type: 'box', layout: 'vertical', width: RANK_WIDTH, flex: 0,
        contents: [{ type: 'text', text: String(rank), weight: 'bold', size: 'sm', color: rank <= 3 ? colors.orange : colors.text }],
      },
      { type: 'text', text: title.trim(), color: colors.text, size: 'xs', flex: 1, wrap: true, maxLines: TITLE_LINES },
      {
        type: 'box', layout: 'vertical', width: VIEWS_WIDTH, flex: 0,
        contents: [{ type: 'text', text: number.format(views), color: colors.secondaryText, size: 'xs', align: 'end' }],
      },
    ],
  };
}

/** data = loadTopPublished() (lib/reports/topPublished.js): 1–10 videos, already ranked. */
export function buildYoutubeTop10({ monthLabel, start, end, syncedOn, videos, actionUrl }, { appBaseUrl } = {}) {
  if (!Array.isArray(videos) || !videos.length || videos.length > MAX_VIDEOS) {
    throw new NotificationRuleError(`"videos" must be an array of 1–${MAX_VIDEOS} items`);
  }
  videos.forEach((v, index) => {
    if (typeof v?.title !== 'string' || !v.title.trim() || !Number.isFinite(v.views)) {
      throw new NotificationRuleError(`videos[${index}] needs a title and a view count`, { index });
    }
  });

  const path = `/reports${reportQuery({ period: 'custom', start, end, type: 'all', top: 'published' })}`;
  return flexCard({
    title: `YouTube Top 10 · ${monthLabel}`,
    subtitle: `Videos published in ${monthLabel}, ranked by views${syncedOn ? ` · Synced ${formatShortDay(syncedOn)}` : ''}`,
    body: [{ type: 'box', layout: 'vertical', contents: videos.flatMap((v, i) => (i ? [divider('md'), row(v, i)] : [row(v, i)])) }],
    button: { label: 'Open Report', uri: resolveActionUrl({ actionUrl, appBaseUrl, path }) },
    altText: `YouTube Top 10 · ${monthLabel}`,
  });
}
