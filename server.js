/*
  YouTube Growth Tools Pro
  Dependency-free Node.js server (Node 18+ required for global fetch)
*/
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const ENV_PATH = path.join(ROOT, '.env');

function loadEnv() {
  if (!fs.existsSync(ENV_PATH)) return;
  const text = fs.readFileSync(ENV_PATH, 'utf8');
  text.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const index = trimmed.indexOf('=');
    if (index === -1) return;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = value;
  });
}
loadEnv();

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.YOUTUBE_API_KEY || '';
const YT_BASE = 'https://www.googleapis.com/youtube/v3';

const categoryMap = {
  '0': 'All Categories',
  '1': 'Film & Animation',
  '2': 'Autos & Vehicles',
  '10': 'Music',
  '15': 'Pets & Animals',
  '17': 'Sports',
  '18': 'Short Movies',
  '19': 'Travel & Events',
  '20': 'Gaming',
  '21': 'Videoblogging',
  '22': 'People & Blogs',
  '23': 'Comedy',
  '24': 'Entertainment',
  '25': 'News & Politics',
  '26': 'Howto & Style',
  '27': 'Education',
  '28': 'Science & Technology',
  '29': 'Nonprofits & Activism',
  '30': 'Movies',
  '31': 'Anime/Animation',
  '32': 'Action/Adventure',
  '33': 'Classics',
  '34': 'Comedy - Movies',
  '35': 'Documentary',
  '36': 'Drama',
  '37': 'Family',
  '38': 'Foreign',
  '39': 'Horror',
  '40': 'Sci-Fi/Fantasy',
  '41': 'Thriller',
  '42': 'Shorts',
  '43': 'Shows',
  '44': 'Trailers'
};

// YouTube videos.list chart=mostPopular does not support every category in every region.
// Core categories use the official chart API. Movie/show sub-categories use search fallback so the UI never fails.
const chartSupportedCategories = new Set(['0', '1', '2', '10', '15', '17', '19', '20', '22', '23', '24', '25', '26', '27', '28', '29']);
const searchOnlyCategories = new Set(['18', '21', '30', '31', '32', '33', '34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44']);
const categorySearchQueries = {
  '18': 'short movie award winning short film',
  '21': 'vlog trending daily vlog',
  '30': 'latest movie trailer official film',
  '31': 'anime animation trailer official',
  '32': 'action adventure movie trailer',
  '33': 'classic movie clips official',
  '34': 'comedy movie trailer official',
  '35': 'documentary film trailer official',
  '36': 'drama movie trailer official',
  '37': 'family movie trailer official',
  '38': 'foreign movie trailer official',
  '39': 'horror movie trailer official',
  '40': 'sci fi fantasy movie trailer official',
  '41': 'thriller movie trailer official',
  '42': 'youtube shorts trending viral',
  '43': 'web series trailer official show',
  '44': 'movie trailer official teaser'
};
const fallbackCategories = Object.entries(categoryMap).map(([id, title]) => ({
  id,
  title,
  assignable: id !== '0',
  mode: chartSupportedCategories.has(id) ? 'chart' : 'search'
}));
const categoryCache = new Map();

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function sendError(res, status, message, detail) {
  sendJson(res, status, { ok: false, error: message, detail: detail || null });
}

function apiReady() {
  return !!API_KEY && !API_KEY.includes('PASTE_') && !API_KEY.includes('YOUR_REAL');
}

function requireKey() {
  if (!apiReady()) {
    const err = new Error('YouTube API key missing. .env file me YOUTUBE_API_KEY add karo.');
    err.status = 500;
    throw err;
  }
}

async function yt(endpoint, params) {
  requireKey();
  const u = new URL(YT_BASE + endpoint);
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') u.searchParams.set(key, String(value));
  });
  u.searchParams.set('key', API_KEY);
  const response = await fetch(u.toString());
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || `YouTube API error ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.detail = data;
    throw err;
  }
  return data;
}

function toInt(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function pct(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function daysBetween(a, b) {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86400000;
}

function ageDays(value) {
  if (!value) return 0;
  const ms = Date.now() - new Date(value).getTime();
  return Math.max(1, Math.floor(ms / 86400000));
}

function median(numbers = []) {
  const clean = numbers.filter(n => Number.isFinite(n)).sort((a, b) => a - b);
  if (!clean.length) return 0;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

function parseDuration(iso = '') {
  const match = String(iso || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return { seconds: 0, label: 'N/A', type: 'Unknown' };
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  const parts = [];
  if (hours) parts.push(String(hours));
  parts.push(String(minutes).padStart(hours ? 2 : 1, '0'));
  parts.push(String(seconds).padStart(2, '0'));
  return {
    seconds: total,
    label: total ? parts.join(':') : 'N/A',
    type: total <= 60 ? 'Shorts style' : total <= 240 ? 'Short video' : total <= 1200 ? 'Long video' : 'Deep long video'
  };
}

function parseVideoId(input = '') {
  const raw = String(input).trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    if (u.hostname.includes('youtu.be')) return u.pathname.split('/').filter(Boolean)[0];
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    const shorts = u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shorts) return shorts[1];
    const embed = u.pathname.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
    if (embed) return embed[1];
  } catch (_) {}
  return raw;
}

function parseChannelInput(input = '') {
  const raw = String(input).trim();
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(raw)) return { type: 'id', value: raw };
  if (raw.startsWith('@')) return { type: 'handle', value: raw };
  try {
    const u = new URL(raw);
    const parts = u.pathname.split('/').filter(Boolean);
    const at = parts.find((p) => p.startsWith('@'));
    if (at) return { type: 'handle', value: at };
    const channelIndex = parts.indexOf('channel');
    if (channelIndex >= 0 && parts[channelIndex + 1]) return { type: 'id', value: parts[channelIndex + 1] };
    const userIndex = parts.indexOf('user');
    if (userIndex >= 0 && parts[userIndex + 1]) return { type: 'username', value: parts[userIndex + 1] };
    const cIndex = parts.indexOf('c');
    if (cIndex >= 0 && parts[cIndex + 1]) return { type: 'query', value: parts[cIndex + 1] };
    if (parts[0]) return { type: 'query', value: parts[0].replace('@', '') };
  } catch (_) {}
  return { type: raw.startsWith('@') ? 'handle' : 'query', value: raw };
}

async function resolveChannel(input) {
  if (!input) throw new Error('Channel ID, handle, URL ya channel name dalo.');
  const parsed = parseChannelInput(input);
  const common = 'snippet,statistics,contentDetails,brandingSettings,topicDetails';
  let data;
  if (parsed.type === 'id') {
    data = await yt('/channels', { part: common, id: parsed.value, maxResults: 1 });
  } else if (parsed.type === 'handle') {
    data = await yt('/channels', { part: common, forHandle: parsed.value, maxResults: 1 });
  } else if (parsed.type === 'username') {
    data = await yt('/channels', { part: common, forUsername: parsed.value, maxResults: 1 });
  } else {
    const search = await yt('/search', { part: 'snippet', q: parsed.value, type: 'channel', maxResults: 1 });
    const channelId = search.items?.[0]?.snippet?.channelId;
    if (!channelId) throw new Error('Channel nahi mila. Channel ID ya @handle try karo.');
    data = await yt('/channels', { part: common, id: channelId, maxResults: 1 });
  }
  const channel = data.items?.[0];
  if (!channel) throw new Error('Channel nahi mila. Channel ID ya @handle sahi check karo.');
  return channel;
}

async function getChannelById(id) {
  if (!id) return null;
  const common = 'snippet,statistics,contentDetails,brandingSettings,topicDetails';
  const data = await yt('/channels', { part: common, id, maxResults: 1 });
  return data.items?.[0] || null;
}

async function getVideosByIds(ids) {
  const clean = [...new Set((ids || []).filter(Boolean))].slice(0, 50);
  if (!clean.length) return [];
  const data = await yt('/videos', { part: 'snippet,statistics,contentDetails,topicDetails', id: clean.join(',') });
  return data.items || [];
}

async function getChannelUploads(channel, max = 20) {
  const playlistId = channel?.contentDetails?.relatedPlaylists?.uploads;
  if (!playlistId) return [];
  const list = await yt('/playlistItems', { part: 'snippet,contentDetails', playlistId, maxResults: Math.min(max, 50) });
  const ids = (list.items || []).map((item) => item.contentDetails?.videoId || item.snippet?.resourceId?.videoId).filter(Boolean);
  return getVideosByIds(ids);
}

async function videoCategories(query) {
  const region = (query.region || 'IN').toUpperCase();
  const cacheKey = `categories:${region}`;
  if (categoryCache.has(cacheKey)) return categoryCache.get(cacheKey);

  if (!apiReady()) {
    return { ok: true, region, source: 'fallback', categories: fallbackCategories };
  }

  try {
    const data = await yt('/videoCategories', { part: 'snippet', regionCode: region });
    const liveCategories = (data.items || []).map(item => {
      const title = item.snippet?.title || categoryMap[item.id] || `Category ${item.id}`;
      categoryMap[item.id] = title;
      return {
        id: item.id,
        title,
        assignable: item.snippet?.assignable !== false,
        channelId: item.snippet?.channelId || '',
        mode: chartSupportedCategories.has(item.id) ? 'chart' : 'search'
      };
    });
    const merged = [fallbackCategories[0], ...liveCategories.filter(cat => cat.id !== '0')];
    const payload = { ok: true, region, source: 'youtube-api', categories: merged };
    categoryCache.set(cacheKey, payload);
    setTimeout(() => categoryCache.delete(cacheKey), 15 * 60 * 1000).unref?.();
    return payload;
  } catch (error) {
    return { ok: true, region, source: 'fallback', warning: error.message, categories: fallbackCategories };
  }
}

function normalizeVideo(video) {
  const s = video.snippet || {};
  const st = video.statistics || {};
  const cd = video.contentDetails || {};
  const views = toInt(st.viewCount);
  const likes = toInt(st.likeCount);
  const comments = toInt(st.commentCount);
  const duration = parseDuration(cd.duration);
  const description = s.description || '';
  const hashtags = description.match(/#[\p{L}\p{N}_]+/gu) || [];
  return {
    id: video.id,
    title: s.title || '',
    description,
    descriptionWords: description.trim() ? description.trim().split(/\s+/).length : 0,
    channelId: s.channelId || '',
    channelTitle: s.channelTitle || '',
    publishedAt: s.publishedAt || '',
    thumbnail: s.thumbnails?.maxres?.url || s.thumbnails?.standard?.url || s.thumbnails?.high?.url || s.thumbnails?.medium?.url || s.thumbnails?.default?.url || '',
    tags: s.tags || [],
    tagCount: (s.tags || []).length,
    hashtags,
    categoryId: s.categoryId || '0',
    category: categoryMap[s.categoryId] || 'Unknown',
    duration,
    views,
    likes,
    comments,
    likeRate: views ? pct((likes / views) * 100) : 0,
    commentRate: views ? pct((comments / views) * 100) : 0,
    likesPer1000: views ? pct((likes / views) * 1000) : 0,
    commentsPer1000: views ? pct((comments / views) * 1000) : 0,
    engagementRate: views ? pct(((likes + comments) / views) * 100) : 0,
    ageDays: ageDays(s.publishedAt),
    viewsPerDay: views ? Math.round(views / Math.max(ageDays(s.publishedAt), 1)) : 0,
    url: `https://www.youtube.com/watch?v=${video.id}`,
    seo: calculateVideoSeo(video)
  };
}

function calculateVideoSeo(video) {
  const s = video.snippet || {};
  const st = video.statistics || {};
  const title = s.title || '';
  const description = s.description || '';
  const tags = s.tags || [];
  const views = toInt(st.viewCount);
  const likes = toInt(st.likeCount);
  const comments = toInt(st.commentCount);
  const titleLen = title.length;
  const descLen = description.length;
  const tagCount = tags.length;
  const engagement = views ? ((likes + comments) / views) * 100 : 0;
  const hasNumbers = /\d/.test(title);
  const hasPowerWord = /(secret|top|best|viral|new|how|why|mistakes|roadmap|explained|review|क्या|कैसे|क्यों|सच|सबसे|टॉप|बेस्ट|viral|trending)/i.test(title);
  const hasHashtag = /#[\p{L}\p{N}_]+/u.test(description);

  const titleScore = clamp((titleLen >= 35 && titleLen <= 75 ? 26 : titleLen >= 20 ? 18 : 10) + (hasNumbers ? 4 : 0) + (hasPowerWord ? 4 : 0), 0, 34);
  const descScore = clamp(descLen >= 600 ? 20 : descLen >= 250 ? 15 : descLen >= 100 ? 10 : 5, 0, 20);
  const tagScore = clamp(tagCount >= 10 ? 18 : tagCount >= 5 ? 13 : tagCount >= 1 ? 8 : 2, 0, 18);
  const engagementScore = clamp(engagement >= 6 ? 18 : engagement >= 3 ? 14 : engagement >= 1 ? 9 : 4, 0, 18);
  const bonus = (hasHashtag ? 5 : 0) + (s.thumbnails ? 5 : 0);
  const score = Math.round(clamp(titleScore + descScore + tagScore + engagementScore + bonus));

  const tips = [];
  if (titleLen < 35) tips.push('Title thoda short hai; 45-65 characters ke beech rakho.');
  if (titleLen > 75) tips.push('Title bahut long hai; mobile screen ke liye short aur clear banao.');
  if (descLen < 250) tips.push('Description me 250+ characters, primary keyword, chapters/links aur CTA add karo.');
  if (tagCount < 5) tips.push('Kam se kam 5-10 relevant tags add karo.');
  if (!hasPowerWord) tips.push('Title me “How”, “Top”, “Best”, “Viral”, “Roadmap”, ya Hindi power word add karo.');
  if (!hasHashtag) tips.push('Description me 2-3 relevant hashtags add karo.');
  if (!tips.length) tips.push('SEO setup strong hai; thumbnail CTR aur first 30-sec retention par focus karo.');

  return { score, titleScore, descScore, tagScore, engagementScore, bonus, tips };
}

function analyzeUploadConsistency(videos) {
  const sorted = videos.map(normalizeVideo).filter(v => v.publishedAt).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
  if (sorted.length < 3) return { score: 45, avgGapDays: null, label: 'More data needed' };
  const gaps = [];
  for (let i = 0; i < sorted.length - 1; i++) gaps.push(daysBetween(sorted[i].publishedAt, sorted[i + 1].publishedAt));
  const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  let score = 45;
  if (avgGap <= 2) score = 95;
  else if (avgGap <= 4) score = 85;
  else if (avgGap <= 7) score = 75;
  else if (avgGap <= 14) score = 60;
  else score = 40;
  return { score, avgGapDays: pct(avgGap), label: avgGap <= 7 ? 'Consistent' : 'Needs consistency' };
}

function extractKeywords(text, limit = 12) {
  const stop = new Set('the a an and or for to of in on with without is are was were this that from into your you my our we us me i it new latest full video shorts youtube how why what when who kya kaise kya kaun kyon क्या कैसे कौन क्यों में है का के की को से पर और या एक सबसे टॉप बेस्ट'.split(/\s+/));
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097F\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !stop.has(w));
  const counts = new Map();
  words.forEach(w => counts.set(w, (counts.get(w) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([keyword, count]) => ({ keyword, count }));
}

function keywordDensity(text, limit = 10) {
  const keywords = extractKeywords(text, limit);
  const total = String(text || '').split(/\s+/).filter(Boolean).length || 1;
  return keywords.map(k => ({ ...k, density: pct((k.count / total) * 100) }));
}

function buildChannelSummary(channel, videos) {
  const c = channel.snippet || {};
  const st = channel.statistics || {};
  const normalized = videos.map(normalizeVideo);
  const totalRecentViews = normalized.reduce((sum, v) => sum + v.views, 0);
  const avgViews = normalized.length ? Math.round(totalRecentViews / normalized.length) : 0;
  const avgEngagement = normalized.length ? pct(normalized.reduce((sum, v) => sum + v.engagementRate, 0) / normalized.length) : 0;
  const consistency = analyzeUploadConsistency(videos);
  const avgSeo = normalized.length ? Math.round(normalized.reduce((sum, v) => sum + v.seo.score, 0) / normalized.length) : 0;
  const subscribers = toInt(st.subscriberCount);
  const channelViews = toInt(st.viewCount);
  const velocityScore = subscribers ? clamp((avgViews / Math.max(subscribers, 1)) * 1000, 0, 100) : clamp(avgViews / 1000, 0, 100);
  const engagementScore = clamp(avgEngagement * 14, 0, 100);
  const overall = Math.round((avgSeo * 0.35) + (consistency.score * 0.25) + (engagementScore * 0.20) + (velocityScore * 0.20));
  const keywords = extractKeywords(normalized.map(v => v.title).join(' '), 14);
  const bestVideos = [...normalized].sort((a, b) => b.views - a.views).slice(0, 8);

  const recommendations = [];
  if (avgSeo < 70) recommendations.push('Titles, descriptions aur tags ko SEO-friendly banao.');
  if (consistency.score < 70) recommendations.push('Fixed upload schedule follow karo: daily ya weekly same time.');
  if (avgEngagement < 2) recommendations.push('Comment question, pinned comment aur stronger CTA use karo.');
  if (bestVideos[0]) recommendations.push(`Best video pattern: “${bestVideos[0].title}” jaise topics repeat karo.`);
  if (!recommendations.length) recommendations.push('Channel growth setup strong hai; ab thumbnail A/B testing aur retention hooks par focus karo.');

  return {
    ok: true,
    channel: {
      id: channel.id,
      title: c.title || '',
      description: c.description || '',
      customUrl: c.customUrl || '',
      publishedAt: c.publishedAt || '',
      country: c.country || '',
      thumbnail: c.thumbnails?.high?.url || c.thumbnails?.medium?.url || '',
      subscribers,
      hiddenSubscriberCount: !!st.hiddenSubscriberCount,
      totalViews: channelViews,
      videoCount: toInt(st.videoCount),
      uploadsPlaylist: channel.contentDetails?.relatedPlaylists?.uploads || ''
    },
    score: overall,
    metrics: {
      recentVideos: normalized.length,
      avgViews,
      avgEngagementRate: avgEngagement,
      avgSeoScore: avgSeo,
      consistency,
      velocityScore: Math.round(velocityScore),
      engagementScore: Math.round(engagementScore)
    },
    keywords,
    bestVideos,
    latestVideos: normalized.slice(0, 12),
    recommendations
  };
}

async function channelAnalyzer(query) {
  const input = query.input || query.channel || query.q;
  const channel = await resolveChannel(input);
  const videos = await getChannelUploads(channel, 24);
  return buildChannelSummary(channel, videos);
}

function buildSuggestedTitles(video, keywords) {
  const main = keywords?.[0]?.keyword || video.category || 'Topic';
  const second = keywords?.[1]?.keyword || 'Growth';
  return [
    `${main}: 7 mistakes jo log ignore kar dete hain`,
    `${main} explained in simple Hindi | ${second} guide`,
    `${main} ka sach: beginners ke liye complete roadmap`,
    `${main} vs ${second}: kaun better hai?`,
    `${main} me viral hone ka practical formula`
  ];
}

function buildDescriptionTemplate(video, keywords) {
  const keyLine = keywords.slice(0, 5).map(k => k.keyword).join(', ');
  return `Video Summary:
Is video me hum ${video.title || 'topic'} ko simple language me explain kar rahe hain.

Key Points:
1. Main problem / context
2. Important facts / steps
3. Practical example
4. Final conclusion

Keywords: ${keyLine}

CTA: Video pasand aaye to like kare, comment me apna question likhe aur channel subscribe kare.

#${(keywords[0]?.keyword || 'youtube').replace(/\s+/g, '')} #Hindi #Explained`;
}

function buildVideoActionPlan(video, keywords) {
  const main = keywords?.[0]?.keyword || video.category || 'topic';
  const actions = [];
  if (video.seo.score < 75) actions.push('Title me primary keyword + curiosity gap add karo aur description 250+ words tak improve karo.');
  if (video.engagementRate < 2) actions.push('Pinned comment me ek direct question dalo: “Aapka opinion kya hai?”');
  if (video.viewsPerDay < 1000) actions.push('Isi topic ka 30-45 sec Shorts cut bana kar long video link pin karo.');
  if (video.tagCount < 8) actions.push(`Tags me ${main}, ${main} Hindi, ${main} explained, ${main} latest jaise variants add karo.`);
  if (video.descriptionWords < 80) actions.push('Description me summary, chapters, source/links, 3 hashtags aur subscribe CTA add karo.');
  if (!actions.length) actions.push('Video foundation strong hai; thumbnail A/B testing aur first 30-second retention improve karo.');
  return actions.slice(0, 6);
}

function buildThumbnailIdeas(video, keywords) {
  const main = keywords?.[0]?.keyword || video.category || 'Topic';
  return [
    `Big face/expression + 2-3 word text: “${main.toUpperCase()} सच?”`,
    `Before/After split thumbnail: left problem, right result, center arrow.`,
    `High contrast object/person + red circle/arrow on main subject.`,
    `Curiosity text: “सबसे बड़ी गलती” / “Hidden Truth” / “Full Roadmap”.`
  ];
}

function buildHookIdeas(video, keywords) {
  const main = keywords?.[0]?.keyword || video.category || 'topic';
  return [
    `0-5 sec: “Agar aap ${main} ko ignore kar rahe ho, to ye mistake costly pad sakti hai.”`,
    `5-15 sec: Problem proof dikhao: news clip, screenshot, ya quick stat.`,
    `15-30 sec: Promise do: “Video ke end tak clear roadmap mil jayega.”`,
    `CTA: “Apna doubt comment karo, main next video me cover karunga.”`
  ];
}

function buildShortsIdeas(video, keywords) {
  const main = keywords?.[0]?.keyword || video.category || 'topic';
  return [
    `${main} ka 1 shocking fact in 30 seconds`,
    `${main} mistake jo beginners karte hain`,
    `${main} vs reality quick comparison`,
    `${main} ke 3 points jo video se learn hue`
  ];
}

function calculateViralPotential(video) {
  const velocity = clamp(Math.log10((video.viewsPerDay || 0) + 1) * 16, 0, 45);
  const engagement = clamp(video.engagementRate * 8, 0, 25);
  const seo = clamp(video.seo.score * 0.2, 0, 20);
  const recency = video.ageDays <= 7 ? 10 : video.ageDays <= 30 ? 6 : 2;
  return Math.round(clamp(velocity + engagement + seo + recency, 0, 100));
}

async function videoAnalyzer(query) {
  const input = query.input || query.video || query.url || query.id;
  const id = parseVideoId(input);
  if (!id) throw new Error('Video URL ya video ID dalo.');
  const videos = await getVideosByIds([id]);
  const video = videos[0];
  if (!video) throw new Error('Video nahi mila. Video ID/URL check karo.');
  const normalized = normalizeVideo(video);
  const combinedText = `${normalized.title} ${normalized.description} ${(normalized.tags || []).join(' ')}`;
  const keywords = extractKeywords(combinedText, 16);
  const density = keywordDensity(combinedText, 10);
  const suggestedTags = [...new Set([...keywords.map(k => k.keyword), ...normalized.tags])].slice(0, 15);
  const suggestions = [
    normalized.seo.score < 75 ? 'Title/description/tags ko optimize karo.' : 'SEO strong hai; thumbnail CTR improve karo.',
    normalized.engagementRate < 2 ? 'Pinned comment me strong question aur CTA lagao.' : 'Engagement achha hai; same content angle continue karo.',
    normalized.description.length < 250 ? 'Description me summary, keywords, links, chapters aur hashtags add karo.' : 'Description length theek hai.',
    normalized.viewsPerDay < 100 ? 'First 24-72 hours push ke liye community post, shorts cut aur social share use karo.' : 'Views velocity active hai; same topic ka follow-up video banao.'
  ];

  let benchmark = null;
  try {
    const channel = await getChannelById(normalized.channelId);
    if (channel) {
      const recent = (await getChannelUploads(channel, 20)).map(normalizeVideo).filter(v => v.id !== normalized.id);
      const avgChannelViews = recent.length ? Math.round(recent.reduce((sum, v) => sum + v.views, 0) / recent.length) : 0;
      const avgChannelEngagement = recent.length ? pct(recent.reduce((sum, v) => sum + v.engagementRate, 0) / recent.length) : 0;
      const performanceIndex = avgChannelViews ? Math.round((normalized.views / avgChannelViews) * 100) : 0;
      benchmark = {
        channelTitle: channel.snippet?.title || normalized.channelTitle,
        recentVideos: recent.length,
        avgChannelViews,
        avgChannelEngagement,
        performanceIndex,
        label: performanceIndex >= 140 ? 'Outperforming channel average' : performanceIndex >= 80 ? 'Near channel average' : performanceIndex ? 'Below channel average' : 'Need more channel data'
      };
    }
  } catch (_) {
    benchmark = null;
  }

  const checks = [
    { label: 'Title length', status: normalized.title.length >= 35 && normalized.title.length <= 75 ? 'Good' : 'Improve', note: `${normalized.title.length} characters` },
    { label: 'Description depth', status: normalized.descriptionWords >= 80 ? 'Good' : 'Improve', note: `${normalized.descriptionWords} words` },
    { label: 'Tags', status: normalized.tagCount >= 5 ? 'Good' : 'Improve', note: `${normalized.tagCount} tags` },
    { label: 'Hashtags', status: normalized.hashtags.length >= 2 ? 'Good' : 'Improve', note: `${normalized.hashtags.length} hashtags` },
    { label: 'Engagement', status: normalized.engagementRate >= 2 ? 'Good' : 'Improve', note: `${normalized.engagementRate}%` }
  ];

  return {
    ok: true,
    video: normalized,
    keywords,
    keywordDensity: density,
    suggestedTags,
    suggestedTitles: buildSuggestedTitles(normalized, keywords),
    descriptionTemplate: buildDescriptionTemplate(normalized, keywords),
    checks,
    benchmark,
    suggestions,
    viralPotential: calculateViralPotential(normalized),
    actionPlan: buildVideoActionPlan(normalized, keywords),
    thumbnailIdeas: buildThumbnailIdeas(normalized, keywords),
    hookIdeas: buildHookIdeas(normalized, keywords),
    shortsIdeas: buildShortsIdeas(normalized, keywords)
  };
}


function categoryTitle(categoryId) {
  return categoryMap[String(categoryId || '0')] || 'All Categories';
}

function isRecoverableChartError(error) {
  const message = String(error?.message || '').toLowerCase();
  return error?.status === 400 && (
    message.includes('requested video chart') ||
    message.includes('videochartnotfound') ||
    message.includes('unsupported') ||
    message.includes('not available') ||
    message.includes('invalid')
  );
}

function buildTrendingPayload({ region, requestedCategoryId, effectiveCategoryId, videos, source, notice, searchQuery }) {
  const normalizedVideos = (videos || []).map(normalizeVideo);
  const categoryBreakdown = Object.values(normalizedVideos.reduce((acc, v) => {
    const key = v.categoryId || '0';
    if (!acc[key]) acc[key] = { categoryId: key, category: v.category, count: 0, totalViews: 0 };
    acc[key].count += 1;
    acc[key].totalViews += v.views;
    return acc;
  }, {})).sort((a, b) => b.count - a.count || b.totalViews - a.totalViews);
  const keywords = extractKeywords(normalizedVideos.map(v => v.title).join(' '), 18);
  const insights = [];
  if (notice) insights.push(notice);
  if (source === 'youtube-search-fallback' && searchQuery) insights.push(`Search fallback query used: “${searchQuery}”.`);
  if (normalizedVideos[0]) insights.push(`Top result: “${normalizedVideos[0].title}” with ${normalizedVideos[0].views.toLocaleString('en-IN')} views.`);
  if (categoryBreakdown[0]) insights.push(`Most visible category in result: ${categoryBreakdown[0].category}.`);
  if (keywords[0]) insights.push(`Trending keyword cluster: ${keywords.slice(0, 5).map(k => k.keyword).join(', ')}.`);
  if (!normalizedVideos.length) insights.push('Is category/region ke liye abhi data nahi mila. All Categories ya broader keyword try kare.');
  return {
    ok: true,
    region,
    categoryId: requestedCategoryId,
    effectiveCategoryId,
    category: categoryTitle(requestedCategoryId),
    effectiveCategory: categoryTitle(effectiveCategoryId),
    source,
    notice,
    searchQuery,
    videos: normalizedVideos,
    categoryBreakdown,
    keywords,
    insights
  };
}

async function trendingSearchFallback(categoryId, region, maxResults) {
  const title = categoryTitle(categoryId);
  const baseQuery = categorySearchQueries[categoryId] || `${title} trending latest`;
  const regionWord = region === 'IN' ? 'India Hindi' : '';
  const searchQuery = `${baseQuery} ${regionWord}`.trim();
  const publishedAfter = new Date(Date.now() - 21 * 86400000).toISOString();
  const search = await yt('/search', {
    part: 'snippet',
    q: searchQuery,
    type: 'video',
    regionCode: region,
    maxResults,
    order: 'viewCount',
    safeSearch: 'moderate',
    publishedAfter
  });
  const ids = (search.items || []).map(item => item.id?.videoId).filter(Boolean);
  const videos = await getVideosByIds(ids);
  return { videos, searchQuery };
}

async function trendingVideos(query) {
  const region = (query.region || 'IN').toUpperCase();
  const requestedCategoryId = String(query.category || query.videoCategoryId || '0');
  const maxResults = Math.min(Math.max(Number(query.maxResults || 24), 1), 50);

  // Some YouTube categories exist in videoCategories.list but do not have a mostPopular chart.
  // For those, use search fallback directly instead of showing the API error.
  if (searchOnlyCategories.has(requestedCategoryId) && requestedCategoryId !== '0') {
    const fallback = await trendingSearchFallback(requestedCategoryId, region, maxResults);
    return buildTrendingPayload({
      region,
      requestedCategoryId,
      effectiveCategoryId: requestedCategoryId,
      videos: fallback.videos,
      source: 'youtube-search-fallback',
      searchQuery: fallback.searchQuery,
      notice: `${categoryTitle(requestedCategoryId)} ke liye official most-popular chart har region me available nahi hota, isliye latest high-view search fallback use hua.`
    });
  }

  const params = { part: 'snippet,statistics,contentDetails', chart: 'mostPopular', regionCode: region, maxResults };
  if (requestedCategoryId && requestedCategoryId !== '0') params.videoCategoryId = requestedCategoryId;

  try {
    const data = await yt('/videos', params);
    return buildTrendingPayload({
      region,
      requestedCategoryId,
      effectiveCategoryId: requestedCategoryId,
      videos: data.items || [],
      source: 'youtube-chart',
      notice: 'Official YouTube most-popular chart se result aya.'
    });
  } catch (error) {
    if (!isRecoverableChartError(error) || requestedCategoryId === '0') throw error;
    const fallback = await trendingSearchFallback(requestedCategoryId, region, maxResults);
    return buildTrendingPayload({
      region,
      requestedCategoryId,
      effectiveCategoryId: requestedCategoryId,
      videos: fallback.videos,
      source: 'youtube-search-fallback',
      searchQuery: fallback.searchQuery,
      notice: `YouTube ne ${categoryTitle(requestedCategoryId)} chart return nahi kiya, isliye fallback search se working results dikhaye gaye.`
    });
  }
}

async function searchVideosByQuery(q, region = 'IN', maxResults = 15, order = 'viewCount', publishedAfter) {
  const params = { part: 'snippet', q, type: 'video', regionCode: region, maxResults, order, safeSearch: 'moderate' };
  if (publishedAfter) params.publishedAfter = publishedAfter;
  const search = await yt('/search', params);
  const ids = (search.items || []).map(item => item.id?.videoId).filter(Boolean);
  return getVideosByIds(ids);
}

function topicIdeasFromVideos(niche, videos) {
  const normalized = videos.map(normalizeVideo).sort((a, b) => b.views - a.views);
  const keywords = extractKeywords(normalized.map(v => v.title).join(' '), 20);
  const topWords = keywords.slice(0, 10).map(k => k.keyword);
  const ideas = [];
  const templates = [
    `${niche}: 7 mistakes jo beginners karte hain`,
    `${niche} full roadmap for beginners`,
    `${niche} se paise kaise kamaye step by step`,
    `${niche} me viral hone ka secret formula`,
    `${niche} latest update explained in simple Hindi`,
    `${niche} vs common myth: real truth`,
    `${niche} case study: zero se growth tak`,
    `${niche} best tools/resources list`,
    `${niche} daily routine jo result deta hai`,
    `${niche} future trends you should know`
  ];
  templates.forEach((title, index) => {
    const source = normalized[index % Math.max(normalized.length, 1)];
    ideas.push({
      title,
      hook: `Start with a bold promise: “Aaj main ${niche} ka woh part bataunga jo most creators miss kar dete hain.”`,
      keywords: topWords.slice(index % 4, (index % 4) + 5),
      score: Math.round(clamp(65 + ((source?.views || 0) / 100000), 65, 96)),
      reason: source ? `Similar high-view video found: ${source.title}` : 'Niche keyword based idea'
    });
  });
  return { ideas, keywords, referenceVideos: normalized.slice(0, 8) };
}

async function viralTopicFinder(query) {
  const niche = query.niche || query.q || 'education';
  const region = (query.region || 'IN').toUpperCase();
  const days = Math.min(Number(query.days || 60), 365);
  const publishedAfter = new Date(Date.now() - days * 86400000).toISOString();
  const videos = await searchVideosByQuery(niche, region, 20, 'viewCount', publishedAfter);
  const result = topicIdeasFromVideos(niche, videos);
  return { ok: true, niche, region, days, ...result };
}

async function competitorAnalyzer(query) {
  const input = query.input || query.channel || query.q;
  const channel = await resolveChannel(input);
  const videos = await getChannelUploads(channel, 50);
  const normalized = videos.map(normalizeVideo);
  const bestVideos = [...normalized].sort((a, b) => b.views - a.views).slice(0, 12);
  const uploadHours = normalized.map(v => new Date(v.publishedAt).getHours()).filter(h => Number.isFinite(h));
  const hourCounts = uploadHours.reduce((acc, h) => (acc[h] = (acc[h] || 0) + 1, acc), {});
  const bestHour = Object.entries(hourCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const keywords = extractKeywords(bestVideos.map(v => v.title).join(' '), 16);
  const patterns = [];
  if (bestVideos.length) patterns.push(`Top performing title pattern: “${bestVideos[0].title}”`);
  if (bestHour !== undefined) patterns.push(`Common upload time: around ${String(bestHour).padStart(2, '0')}:00`);
  patterns.push(`Strong keywords: ${keywords.slice(0, 6).map(k => k.keyword).join(', ') || 'not enough data'}`);
  return {
    ok: true,
    competitor: buildChannelSummary(channel, videos),
    bestVideos,
    uploadTiming: { bestHour: bestHour !== undefined ? `${String(bestHour).padStart(2, '0')}:00` : 'Not enough data', hourCounts },
    keywords,
    patterns
  };
}

function makeNicheCandidates(seed, intent = 'all') {
  const base = String(seed || '').trim() || 'AI tools';
  const baseIdeas = [
    `${base} for beginners`,
    `${base} tutorials Hindi`,
    `${base} explained`,
    `${base} mistakes`,
    `${base} tools`,
    `${base} news updates`,
    `${base} shorts`,
    `${base} case study`,
    `${base} roadmap`,
    `${base} earning`,
    `${base} tips and tricks`,
    `${base} myths`,
    `${base} latest 2026`,
    `${base} step by step`,
    `${base} comparison`,
    `${base} review`
  ];
  const intentMap = {
    shorts: [`${base} facts shorts`, `${base} viral shorts`, `${base} 30 seconds`, `${base} quick tips`],
    long: [`${base} complete course`, `${base} full guide`, `${base} documentary`, `${base} masterclass`],
    faceless: [`${base} faceless channel`, `${base} voice over`, `${base} story format`, `${base} animated explainer`],
    hindi: [`${base} Hindi`, `${base} आसान भाषा`, `${base} हिंदी में`, `${base} भारत`]
  };
  const extra = intentMap[intent] || [];
  return [...new Set([...extra, ...baseIdeas])];
}

function buildNicheVerdict({ opportunity, competition, demand, avgEng }) {
  if (opportunity >= 75) return 'High potential: is niche par content banana worth hai.';
  if (demand >= 70 && competition >= 70) return 'Demand high hai, lekin competition bhi high hai; unique angle chahiye.';
  if (demand < 35) return 'Demand low lag rahi hai; title angle ya broader keyword test karo.';
  if (avgEng < 1.5) return 'Engagement weak hai; controversial question ya problem-solution format use karo.';
  return 'Moderate potential: consistency aur better packaging se work kar sakta hai.';
}

function buildNicheContentPlan(candidate, keywords = [], intent = 'all') {
  const main = keywords[0] || candidate;
  const angle = keywords[1] || 'beginners';
  const formats = intent === 'shorts'
    ? ['Daily Shorts facts', 'Myth vs fact', '30-second explainers']
    : intent === 'faceless'
      ? ['Voice-over explainer', 'Animated listicle', 'Screen-record tutorial']
      : ['Long explainer', 'Shorts funnel', 'Community poll'];
  return {
    audience: candidate.toLowerCase().includes('hindi') || intent === 'hindi'
      ? 'Hindi beginners aur India audience jo simple language me answer chahte hain.'
      : 'Beginners, students, creators aur problem-solution search karne wali audience.',
    formats,
    uploadPlan: '30 days: 8 long videos + 20 Shorts + 4 community polls. Har long video se 2-3 Shorts nikale.',
    contentPillars: [
      `${main} basics`,
      `${main} mistakes`,
      `${main} tools/resources`,
      `${main} latest updates`,
      `${main} case studies`
    ],
    firstWeekPlan: [
      `${candidate} beginner guide`,
      `${candidate} common mistakes`,
      `${candidate} quick facts Shorts`,
      `${candidate} case study / example`
    ],
    lowCompetitionAngles: [
      `${candidate} in Hindi`,
      `${candidate} for beginners 2026`,
      `${candidate} step by step`,
      `${candidate} practical example`,
      `${main} vs ${angle}`
    ]
  };
}

function buildNicheRiskNotes({ demand, competition, freshness, avgEng }) {
  const notes = [];
  if (competition > 75) notes.push('Competition high hai: same topic par unique promise/thumbnail zaroori hai.');
  if (demand < 45) notes.push('Demand low signal: broader keyword ya current news angle mix karo.');
  if (freshness < 35) notes.push('Recent uploads kam hain: trend validation ke liye Viral Topic Finder se cross-check karo.');
  if (avgEng < 1.5) notes.push('Engagement weak hai: opinions, polls, comments questions aur controversy angle test karo.');
  if (!notes.length) notes.push('Risk low/moderate hai: 30-day content test run kar sakte ho.');
  return notes;
}

async function nicheFinder(query) {
  const seed = query.seed || query.niche || query.q || 'AI tools';
  const region = (query.region || 'IN').toUpperCase();
  const intent = (query.intent || 'all').toLowerCase();
  const candidates = makeNicheCandidates(seed, intent).slice(0, 12);
  const results = [];
  for (const candidate of candidates) {
    try {
      const videos = await searchVideosByQuery(candidate, region, 10, 'viewCount');
      const normalized = videos.map(normalizeVideo);
      const avgViews = normalized.length ? normalized.reduce((s, v) => s + v.views, 0) / normalized.length : 0;
      const medianViews = median(normalized.map(v => v.views));
      const avgEng = normalized.length ? normalized.reduce((s, v) => s + v.engagementRate, 0) / normalized.length : 0;
      const uniqueChannels = new Set(normalized.map(v => v.channelId).filter(Boolean)).size;
      const recentVideos = normalized.filter(v => v.ageDays <= 45).length;
      const avgAge = normalized.length ? normalized.reduce((s, v) => s + v.ageDays, 0) / normalized.length : 0;
      const demand = clamp((Math.log10(avgViews + 1) * 19) + (recentVideos * 3), 0, 100);
      const channelDiversity = normalized.length ? uniqueChannels / normalized.length : 1;
      const competition = clamp((channelDiversity * 45) + (normalized.length * 3) + (avgViews > 250000 ? 20 : avgViews > 50000 ? 10 : 0), 10, 100);
      const freshness = clamp(recentVideos * 10 + (avgAge <= 60 ? 20 : 0), 0, 100);
      const opportunity = Math.round(clamp((demand * 0.45) + ((100 - competition) * 0.25) + (avgEng * 5) + (freshness * 0.15), 0, 100));
      const keywords = extractKeywords(normalized.map(v => v.title).join(' '), 10).map(k => k.keyword);
      const contentPlan = buildNicheContentPlan(candidate, keywords, intent);
      const starterTitles = [
        `${candidate}: 5 चीजें जो हर beginner को जाननी चाहिए`,
        `${candidate} ka complete roadmap | simple Hindi`,
        `${candidate} me sabse badi galti aur uska solution`,
        `${candidate} vs reality: sach kya hai?`,
        `${candidate} ke 7 high-demand video ideas`
      ];
      results.push({
        niche: candidate,
        opportunityScore: opportunity,
        demandScore: Math.round(demand),
        competitionScore: Math.round(competition),
        difficultyScore: Math.round(competition),
        freshnessScore: Math.round(freshness),
        avgViews: Math.round(avgViews),
        medianViews: Math.round(medianViews),
        avgEngagementRate: pct(avgEng),
        uniqueChannels,
        recentVideos,
        keywords,
        verdict: buildNicheVerdict({ opportunity, competition, demand, avgEng }),
        contentGap: keywords.slice(0, 4).length ? `Gap angle: ${keywords.slice(0, 4).join(' + ')} ko simple Hindi examples ke saath cover karo.` : 'Gap angle: beginner-friendly practical examples add karo.',
        monetization: candidate.toLowerCase().includes('course') || candidate.toLowerCase().includes('earning') ? 'Course, affiliate, templates aur consultation fit ho sakte hain.' : 'Affiliate tools, PDF guide, newsletter aur paid community fit ho sakte hain.',
        audience: contentPlan.audience,
        suggestedFormats: contentPlan.formats,
        uploadPlan: contentPlan.uploadPlan,
        contentPillars: contentPlan.contentPillars,
        firstWeekPlan: contentPlan.firstWeekPlan,
        lowCompetitionAngles: contentPlan.lowCompetitionAngles,
        riskNotes: buildNicheRiskNotes({ demand, competition, freshness, avgEng }),
        starterTitles,
        sampleVideos: normalized.slice(0, 3)
      });
    } catch (e) {
      results.push({ niche: candidate, error: e.message, opportunityScore: 0 });
    }
  }
  results.sort((a, b) => (b.opportunityScore || 0) - (a.opportunityScore || 0));
  return { ok: true, seed, region, intent, niches: results, bestPick: results[0] || null };
}

async function growthScoreChecker(query) {
  const input = query.input || query.channel || query.q;
  const channel = await resolveChannel(input);
  const videos = await getChannelUploads(channel, 24);
  const summary = buildChannelSummary(channel, videos);
  const breakdown = {
    titleSeo: summary.metrics.avgSeoScore,
    consistency: summary.metrics.consistency.score,
    engagement: summary.metrics.engagementScore,
    videoPerformance: summary.metrics.velocityScore,
    overall: summary.score
  };
  return { ok: true, channel: summary.channel, score: summary.score, breakdown, recommendations: summary.recommendations, bestVideos: summary.bestVideos };
}

const apiRoutes = {
  '/api/channel-analyzer': channelAnalyzer,
  '/api/video-analyzer': videoAnalyzer,
  '/api/video-categories': videoCategories,
  '/api/viral-topic-finder': viralTopicFinder,
  '/api/trending-video-finder': trendingVideos,
  '/api/competitor-analyzer': competitorAnalyzer,
  '/api/niche-finder': nicheFinder,
  '/api/growth-score-checker': growthScoreChecker
};

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
  }[ext] || 'application/octet-stream';
}

function serveStatic(req, res, pathname) {
  let filePath = pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, pathname.replace(/^\//, ''));
  if (!filePath.startsWith(PUBLIC_DIR)) return sendError(res, 403, 'Forbidden');
  fs.readFile(filePath, (err, content) => {
    if (err) return sendError(res, 404, 'File not found');
    res.writeHead(200, { 'Content-Type': contentType(filePath), 'Cache-Control': 'public, max-age=300' });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
    return res.end();
  }
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;
  if (pathname === '/api/health') return sendJson(res, 200, { ok: true, apiKeyConfigured: apiReady(), serverTime: new Date().toISOString() });
  if (apiRoutes[pathname]) {
    try {
      const payload = await apiRoutes[pathname](parsed.query || {});
      return sendJson(res, 200, payload);
    } catch (err) {
      return sendError(res, err.status || 500, err.message || 'Server error', err.detail || null);
    }
  }
  return serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log(`YouTube Growth Tools Pro running: http://localhost:${PORT}`);
});
